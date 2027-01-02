/**
 * Keeps one signed-in user's planner and their cloud documents in step. The
 * device copy is the working copy; `base` is what the server last agreed to,
 * so whatever differs from it still has to be saved. Every write reads the
 * server's copy first and merges, inside a transaction. No Firebase and no
 * React here: the server is a `Remote`, the planner is reached through `Host`.
 */
import { backUpBeforeReset, validateState, type Store } from "../persist";
import { isDateKey, toKey } from "../dates";
import { settle } from "../day";
import { createEmptyState } from "../seed";
import { keepBudget } from "../money";
import { keepDocs } from "../planner-docs";
import { stickyAfterRestore } from "../sticky";
import type { Lead, Mark } from "../lead";
import type { PlannerState } from "../types";
import { metaOf, readUserCopy, saveUserCopy, saveUserState, userKey, type Cursor, type Note } from "./copy";
import {
  countChanges,
  diffDocs,
  equal,
  isCollection,
  merge3,
  mergeDocs,
  weave,
  type Collection,
  type Doc,
  type DocChange,
  type Docs,
} from "./merge";
import { fromDocs, rememberRemoved, toDocs } from "./shape";
import type { createUsage } from "./usage";

export * from "./copy";

/** Which write of each device a document last took: `{ [device]: seq }`. */
export type Seen = Record<string, number>;
export interface ServerDoc {
  doc: Doc;
  seen: Seen;
}
export type DocWrite = DocChange & { seen: Seen };

export interface Batch {
  /** What changed at one moment, from both queries. */
  docs: Docs;
  seen: Record<string, Seen>;
  /** Newest server time each query answered with, in ms. */
  newest: Partial<Cursor>;
  /** True once the server, not only a cache, has answered both queries. */
  synced: boolean;
}

export interface Remote {
  /** Calls `on` with documents changed after `since` (all when null), then as they change. */
  listen(since: Cursor, on: (batch: Batch) => void, onError: (error: unknown) => void): () => void;
  /**
   * Reads these documents and writes what `build` returns for them, all or
   * nothing. `build` may run again if one changes meanwhile. A write with no
   * changes is left out. Resolves only when the server has accepted.
   */
  transact(names: string[], build: (server: Record<string, ServerDoc | null>) => DocWrite[]): Promise<void>;
  /** Every document, straight from the server. */
  fetchAll(): Promise<{ docs: Docs; newest: Cursor }>;
}

export type SyncStatus = "off" | "starting" | "saved" | "saving" | "offline" | "paused" | "error";
export interface SyncReport {
  syncStatus: SyncStatus;
  syncMessage: string | null;
  lastSyncedAt: number | null;
  pendingCount: number;
}

export interface Host {
  get(): PlannerState;
  /** Must take effect at once: the next `get` returns it. */
  set(state: PlannerState): void;
  online(): boolean;
  visible(): boolean;
  report(report: SyncReport): void;
}

export const PUSH_DELAY = 2500;
const OVERLAP = 2 * 60 * 1000;
const FIRST_WAIT = 60 * 1000;
const MAX_WAIT = 15 * 60 * 1000;
/** How long a hidden page still waits for the server's first answer, to send what is waiting. */
const LAST_CALL = 10 * 1000;
/** Days sent along with the open tasks in one transaction, well under Firestore's 500. */
const GROUP_DAYS = 400;
/** Times a document may be sent with no edit here in between. */
const MAX_REPEATS = 5;
/** Writes of one document remembered while unanswered. */
const MAX_NOTES = 8;
/** Devices remembered in a document. */
const SEEN_DEVICES = 20;

const PAUSED = "Sync is paused until tomorrow to stay inside the free limit. Your changes are safe on this device.";
const FULL =
  "Sync is stopped: this browser's storage is full or blocked. Free some space, and keep this tab open meanwhile.";

/* Errors that the same write would only get again */
const PERMANENT = new Set(["permission-denied", "invalid-argument", "out-of-range", "unimplemented"]);
/* Errors that pass by themselves and need no message */
const QUIET = new Set(["unavailable", "aborted", "deadline-exceeded", "failed-precondition", "cancelled"]);
const codeOf = (error: unknown) => (error as { code?: string } | null)?.code ?? "";
const errorText = (error: unknown) => {
  const code = codeOf(error);
  if (code === "permission-denied") return "The server refused access. Your data is safe on this device.";
  if (code === "resource-exhausted") return "Today's free cloud limit is used up. Sync will try again later.";
  return "Sync hit a problem and will try again. Your data is safe on this device.";
};

function label(name: string) {
  const [folder, id] = name.split("/");
  if (folder === "days") return `the day ${id}`;
  if (id === "prefs") return "your settings";
  if (id === "extras") return "your lists";
  return id.startsWith("journal-") ? `the ${id.slice(8)} journal` : id;
}

/** `docs` as a planner, or null when some of it cannot be read. */
export function plannerFrom(docs: Docs, local: PlannerState): PlannerState | null {
  const { state, lost } = validateState(
    fromDocs(docs, local) as unknown as Record<string, unknown>,
    createEmptyState(local.currentDate),
  );
  return lost ? null : state;
}

/**
 * Documents to send, in groups that must succeed together: the open tasks and
 * the days tasks are finished in. Everything else goes alone, so one refused
 * document holds nothing else back.
 */
function grouped(changes: DocChange[], unanswered: string[]): string[][] {
  const names = changes.map((c) => c.doc);
  // A task moves between the open list and a day, or between two days: never half of it
  const together = changes
    .filter((c) => c.doc === "data/tasks" || (c.doc.startsWith("days/") && c.changes.some((x) => x.path[0] === "tasks")))
    .map((c) => c.doc)
    .sort((a) => (a === "data/tasks" ? -1 : 0))
    .slice(0, GROUP_DAYS + 1);
  /* A write of the open list or of a day is still unanswered: the server may
     hold a task there that this device has not counted yet, so that document
     goes along, to take the task out */
  if (together.length) {
    for (const n of unanswered) {
      if ((n === "data/tasks" || n.startsWith("days/")) && !together.includes(n)) together.push(n);
    }
    together.sort((a) => (a === "data/tasks" ? -1 : 0));
  }
  const rest = names.filter((n) => !together.includes(n)).map((n) => [n]);
  return together.length ? [together, ...rest] : rest;
}

/** Ids of the tasks that are not the same in both, in any of these documents. */
function changedTasks(names: string[], from: Docs, to: Docs) {
  const ids = new Set<string>();
  for (const n of names) {
    const a = from[n]?.tasks;
    const b = to[n]?.tasks;
    const before = isCollection(a) ? a.items : {};
    const after = isCollection(b) ? b.items : {};
    for (const id of Object.keys({ ...before, ...after })) {
      if (!equal(before[id], after[id])) ids.add(id);
    }
  }
  return ids;
}

/** The devices that wrote last, this write's own always among them (its clock may be far off). */
function stamp(seen: Seen | undefined, device: string, seq: number): Seen {
  const others = Object.entries(seen ?? {})
    .filter(([id]) => id !== device)
    .sort((a, b) => b[1] - a[1])
    .slice(0, SEEN_DEVICES - 1);
  return Object.fromEntries([...others, [device, seq]]);
}

export function createSync(options: {
  uid: string;
  remote: Remote;
  host: Host;
  store: Store;
  usage: ReturnType<typeof createUsage>;
  /** Left out, nobody else writes this copy. */
  lead?: Pick<Lead, "holds" | "write" | "sending" | "settling">;
}) {
  const { uid, remote, host, store, usage, lead } = options;
  const meta = () => metaOf(store, uid);

  let stopListening: (() => void) | null = null;
  let pulled = false; // the server has answered since we started listening
  let pushing: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let leaving: ReturnType<typeof setTimeout> | null = null;
  let failure: string | null = null;
  let full = false; // the device copy could not be saved
  let wait = FIRST_WAIT;
  let lastSyncedAt: number | null = null;
  let stopped = false;
  let waiting: (() => void)[] = [];
  let scheduled = "";
  let lastSeq = 0;
  /** The last write of each document known to have reached the server. */
  const committed: Record<string, number> = {};
  /** Documents folded in while a write of theirs was on its way. */
  let heard = new Set<string>();
  /** Documents the server will not take, as they were when it refused. */
  const refused = new Map<string, Doc>();
  const repeats = new Map<string, number>();
  /** Times in a row a group was put off until the listener caught up. */
  let putOff = 0;
  /** The documents as sync itself last left them; anything else is an edit made here. */
  let expected: Docs = {};

  const pending = (local = toDocs(host.get())) => diffDocs(meta().base, local);
  const blocked = (name: string, local: Docs) =>
    (refused.has(name) && equal(refused.get(name), local[name] ?? {})) ||
    (repeats.get(name) ?? 0) >= MAX_REPEATS;
  /**
   * The documents as they may be sent now. A task that moved into one the server
   * will not take stays where the server has it: sending only the half that
   * removes it would leave it nowhere online.
   */
  function outgoing(local: Docs): Docs {
    const tasksIn = (doc: Doc | undefined): Collection =>
      isCollection(doc?.tasks) ? doc.tasks : { items: {}, order: [] };
    const stuck = new Set(
      Object.keys(local).filter((n) => blocked(n, local)).flatMap((n) => Object.keys(tasksIn(local[n]).items)),
    );
    if (!stuck.size) return local;
    const out = { ...local };
    for (const [name, doc] of Object.entries(meta().base)) {
      const had = tasksIn(doc);
      const now = tasksIn(local[name]);
      const kept = Object.keys(had.items).filter((id) => stuck.has(id) && !(id in now.items));
      if (!kept.length || blocked(name, local)) continue;
      const items: Doc = { ...now.items, ...Object.fromEntries(kept.map((id) => [id, had.items[id]])) };
      out[name] = { ...local[name], tasks: { items, order: weave(now.order, had.order).filter((id) => id in items) } };
    }
    return out;
  }
  const sendable = (local = toDocs(host.get())) =>
    pending(outgoing(local)).filter((c) => !blocked(c.doc, local));

  function report(local = toDocs(host.get())) {
    if (stopped) return;
    const changes = pending(local);
    const count = countChanges(changes);
    const stuck = changes.filter((c) => blocked(c.doc, local)).map((c) => label(c.doc));
    const paused = usage.exceeded();
    const problem = full
      ? FULL
      : (failure ??
        (stuck.length
          ? `Could not save ${stuck.join(", ")} online. It is kept on this device.`
          : null));
    const status: SyncStatus = paused
      ? "paused"
      : problem
        ? "error"
        : !host.online()
          ? "offline"
          : count
            ? "saving"
            : pulled || lastSyncedAt
              ? "saved"
              : "starting";
    host.report({
      syncStatus: status,
      syncMessage: paused ? PAUSED : problem,
      lastSyncedAt,
      pendingCount: count,
    });
  }

  /** The planner and everything agreed about it, in one write. */
  function save() {
    if (!ours()) return false;
    const write = (mark?: Mark) => saveUserState(store, uid, host.get(), mark);
    full = !(lead ? lead.write(write) : write());
    return !full;
  }

  /** False once another window has taken over, even if this one has not been told yet. */
  function ours() {
    if (!stopped && lead && !lead.holds()) stop();
    return !stopped;
  }

  const settleWaiting = () => {
    const done = waiting;
    waiting = [];
    done.forEach((f) => f());
  };

  function stay() {
    if (leaving) clearTimeout(leaving);
    leaving = null;
  }

  function detach() {
    stay();
    stopListening?.();
    stopListening = null;
    pulled = false; // pull again before the next push
  }

  function retryLater() {
    retryTimer ??= setTimeout(() => {
      retryTimer = null;
      failure = null;
      wake();
      if (pulled) schedule();
    }, wait);
    wait = Math.min(wait * 2, MAX_WAIT); // back to the start only when a write succeeds
  }

  function fail(error: unknown) {
    if (stopped) return;
    if (!QUIET.has(codeOf(error))) {
      failure = errorText(error);
      detach();
    }
    retryLater();
    report();
    settleWaiting();
  }

  /**
   * What these documents are measured from: the copy last agreed, or an empty
   * planner's, so a default nobody chose never replaces what is online.
   */
  function startOf(names: string[]): Docs {
    const { base } = meta();
    const blank = names.every((n) => base[n]) ? {} : toDocs(createEmptyState(host.get().currentDate));
    return Object.fromEntries(names.map((n) => [n, base[n] ?? blank[n] ?? {}]));
  }

  /**
   * Takes server copies into the planner and into `base`, together. `agreed`
   * replaces the base of documents the server is now known to have had from us.
   */
  function fold(docs: Docs, agreed: Docs) {
    const m = meta();
    const base = { ...m.base, ...startOf(Object.keys(docs)), ...agreed };
    const before = host.get();
    const local = toDocs(before);
    const merged = mergeDocs(base, local, docs);
    if (diffDocs(local, merged).length) {
      const next = plannerFrom(merged, before);
      if (!next) return false;
      host.set(next);
      expected = toDocs(next);
    }
    m.base = { ...base, ...docs };
    return true;
  }

  /* The two queries first answer one after the other. Their answers are taken
     together, or a task could be seen both open and finished, or neither */
  let held: Batch[] = [];

  function receive(batch: Batch) {
    if (!ours()) return;
    const reads = Object.keys(batch.docs).length;
    if (reads) usage.add(reads, 0);
    else if (!pulled) usage.add(1, 0); // an empty answer still costs a read
    if (!batch.synced && !pulled) {
      held.push(batch);
      return;
    }
    const all = [...held, batch];
    held = [];
    const incoming: Docs = Object.assign({}, ...all.map((x) => x.docs));
    const seen: Batch["seen"] = Object.assign({}, ...all.map((x) => x.seen));
    const newest: Partial<Cursor> = Object.assign({}, ...all.map((x) => x.newest));

    const m = meta();
    const docs: Docs = {};
    const agreed: Docs = {};
    for (const [name, doc] of Object.entries(incoming)) {
      const mine = seen[name]?.[m.device] ?? 0;
      if (mine < (committed[name] ?? 0)) continue; // from before a write we know arrived
      const note = m.inFlight[name]?.find((n) => n.seq === mine);
      if (note) {
        // It did arrive: what was sent counts as agreed, so later changes to it win
        agreed[name] = note.sent;
        committed[name] = mine;
        /* A later write may still be on its way: its record stays, taking in
           what has arrived since, or its values would pass for new edits */
        const later = m.inFlight[name]
          .filter((n) => n.seq > mine)
          .map((n) => ({ ...n, sent: (merge3(note.sent, n.sent, doc) ?? {}) as Doc }));
        if (later.length) m.inFlight[name] = later;
        else delete m.inFlight[name];
      } else if (m.inFlight[name]) {
        /* A write of ours is not there yet. What it will be agreed as takes in
           what arrived meanwhile, or finishing it would forget we have seen this */
        const from = startOf([name])[name];
        m.inFlight[name] = m.inFlight[name].map((n) => ({ ...n, sent: (merge3(from, n.sent, doc) ?? {}) as Doc }));
      }
      docs[name] = doc;
      heard.add(name);
    }
    if (Object.keys(docs).length && !fold(docs, agreed)) return fail({ code: "unreadable" });
    let newer = false;
    for (const [from, at] of Object.entries(newest) as [keyof Cursor, number | null][]) {
      if (at === null || at <= (m.cursor[from] ?? 0)) continue;
      m.cursor = { ...m.cursor, [from]: at };
      newer = true;
    }
    if (Object.keys(docs).length || newer) save();
    // Only while still listening: after a detach, pull again
    if (batch.synced && !pulled && stopListening) {
      pulled = true;
      lastSyncedAt = Date.now();
      if (host.visible()) schedule();
      else leave();
      settleWaiting();
    }
    if (usage.exceeded()) detach();
    report();
  }

  function subscribe() {
    held = [];
    const { days, data } = meta().cursor;
    const from = (at: number | null) => (at === null ? null : at - OVERLAP);
    stopListening = remote.listen({ days: from(days), data: from(data) }, receive, fail);
  }

  function listen() {
    if (stopListening || stopped || failure || usage.exceeded()) return;
    if (!host.online() || !host.visible()) return;
    subscribe();
  }

  /** Drops the record of one write, and with `older` of those before it too. */
  function forget(names: string[], seq: number, older = false) {
    const { inFlight } = meta();
    for (const n of names) {
      const left = (inFlight[n] ?? []).filter((x) => (older ? x.seq > seq : x.seq !== seq));
      if (left.length) inFlight[n] = left;
      else delete inFlight[n];
    }
  }

  /** One transaction: read, merge with what is there, write what differs. */
  async function send(names: string[]) {
    if (!ours()) return;
    const m = meta();
    const local = outgoing(toDocs(host.get()));
    const sent: Docs = Object.fromEntries(names.map((n) => [n, local[n] ?? {}]));
    const was = startOf(names);
    const earlier: Record<string, Note[]> = Object.fromEntries(names.map((n) => [n, m.inFlight[n] ?? []]));
    const seq = (lastSeq = Math.max(Date.now(), lastSeq + 1));
    // Noted before it is sent: the answer may never arrive
    for (const n of names) {
      const notes = [...earlier[n], { seq, sent: sent[n] }];
      // The oldest is the likeliest to have arrived, so it is never the one let go
      m.inFlight[n] = notes.length > MAX_NOTES ? [notes[0], ...notes.slice(1 - MAX_NOTES)] : notes;
    }
    if (!save()) throw { code: "device-full" };
    lead?.sending();
    heard = new Set();

    let result: Docs = {};
    let wrote: string[] = [];
    let behind = false;
    let built = false;
    const attempt = remote.transact(names, (server) => {
      built = true;
      usage.add(names.length, 0);
      const base: Docs = {};
      const theirs: Docs = {};
      for (const n of names) {
        const found = server[n];
        if (!found) continue;
        base[n] = earlier[n].find((x) => x.seq === found.seen[m.device])?.sent ?? was[n];
        theirs[n] = found.doc;
      }
      /* The server has a task change not heard here yet. It may be one half of a
         tick made elsewhere, so wait for the listener, which brings both halves:
         writing now could bring the task back, or lose what both started from */
      behind = putOff < MAX_REPEATS && changedTasks(Object.keys(theirs), base, theirs).size > 0;
      if (behind) return [];
      result = mergeDocs(base, sent, theirs, local);
      const list = "data/sticky";
      if (result[list]) result[list] = rememberRemoved(result[list], theirs[list]);
      const writes = names.map((n) => ({
        doc: n,
        changes: diffDocs({ [n]: theirs[n] ?? {} }, { [n]: result[n] ?? {} })[0]?.changes ?? [],
        seen: stamp(server[n]?.seen, m.device, seq),
      }));
      wrote = writes.filter((w) => w.changes.length).map((w) => w.doc);
      return ours() ? writes : [];
    });
    try {
      await attempt;
    } catch (error) {
      /* Refused, or never got as far as writing: this one did not arrive. Earlier
         ones still may have */
      if (!stopped && (!built || PERMANENT.has(codeOf(error)))) {
        forget(names, seq);
        save();
      }
      throw error;
    }
    if (!ours()) return;
    usage.add(0, wrote.length);

    const now = meta();
    if (behind) {
      putOff += 1;
      forget(names, seq); // nothing was written; what was heard meanwhile stays
      save();
      return;
    }
    putOff = 0;
    const docs: Docs = {};
    const agreed: Docs = {};
    for (const n of names) {
      if (wrote.includes(n)) repeats.set(n, (repeats.get(n) ?? 0) + 1);
      refused.delete(n);
      // Gone already: an answer from the listener showed it had arrived
      const note = now.inFlight[n]?.find((x) => x.seq === seq);
      if (!note) continue;
      forget([n], seq, true);
      // Nothing written and something newer heard: that stands
      if (!wrote.includes(n) && heard.has(n)) continue;
      if (wrote.includes(n)) committed[n] = seq;
      agreed[n] = note.sent;
      docs[n] = result[n] ?? {};
    }
    if (!fold(docs, agreed)) throw { code: "unreadable" };
    save();
  }

  function push(): Promise<void> {
    if (timer) clearTimeout(timer);
    timer = null;
    if (pushing) return pushing;
    if (stopped || !pulled || failure || !host.online() || usage.exceeded() || (full && !save())) {
      report();
      return Promise.resolve();
    }
    if (!sendable().length) {
      report();
      return Promise.resolve();
    }
    pushing = (async () => {
      let problem: { error: unknown } | null = null;
      const tried = new Set<string>();
      // Another window may be taking the lead at this very moment: what is sent now it would not know of
      const early = lead?.settling() ?? 0;
      if (early) await new Promise((resolve) => setTimeout(resolve, early));
      for (;;) {
        // Grouped afresh: a task may have been ticked while the last one was on its way
        const names = grouped(sendable(), Object.keys(meta().inFlight)).find((group) => !group.some((n) => tried.has(n)));
        if (!names || stopped || usage.exceeded()) break;
        names.forEach((n) => tried.add(n));
        try {
          await send(names);
          wait = FIRST_WAIT;
          lastSyncedAt = Date.now();
        } catch (error) {
          if (!PERMANENT.has(codeOf(error))) {
            problem = { error };
            break;
          }
          // Not tried again until it changes, or the app is reopened
          const local = toDocs(host.get());
          for (const n of names) refused.set(n, local[n] ?? {});
        }
      }
      pushing = null;
      if (problem && !full) fail(problem.error);
      report();
      // Edits made while that was on its way
      if (!problem && !failure && sendable().length) schedule();
    })();
    report();
    return pushing;
  }

  function schedule() {
    if (stopped) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void push(), PUSH_DELAY);
  }

  /** Sends what is waiting before the page goes. */
  function leave() {
    void push();
    detach();
  }

  /** Call when the page is shown or hidden, or the connection changes. */
  function wake() {
    if (stopped) return;
    if (!host.visible()) {
      // Nothing can be sent before the server has answered: wait for that, but not for long
      if (stopListening && !pulled && host.online() && sendable().length) leaving ??= setTimeout(leave, LAST_CALL);
      else leave();
    } else if (!host.online() || usage.exceeded()) {
      detach();
    } else {
      stay();
      listen();
    }
    report();
  }

  function stop() {
    stopped = true;
    detach();
    if (timer) clearTimeout(timer);
    if (retryTimer) clearTimeout(retryTimer);
    timer = retryTimer = null;
    settleWaiting();
  }

  return {
    start() {
      stopped = false;
      expected = toDocs(host.get());
      // Hidden before this was even loaded: the same last call
      if (!host.visible() && host.online() && !usage.exceeded() && sendable().length) subscribe();
      wake();
    },
    wake,
    /** Call after every change to the planner. */
    changed() {
      if (stopped) return;
      const local = toDocs(host.get());
      if (diffDocs(expected, local).length) {
        repeats.clear();
        expected = local;
      }
      if (!stopListening) listen(); // a new day may have lifted a pause
      report(local);
      const changes = sendable(local);
      if (!changes.length) return;
      // Changes to device-only things (theme, timer) must not put off saving an edit
      const edits = JSON.stringify(changes);
      if (edits !== scheduled || !timer) {
        scheduled = edits;
        schedule();
      }
    },
    /** Tries to save everything now. */
    async flush(timeout = 8000): Promise<{ ok: boolean; pending: number }> {
      const limit = new Promise<void>((resolve) => setTimeout(resolve, timeout));
      const work = async () => {
        if (!sendable().length || !host.online() || usage.exceeded()) return;
        failure = null;
        if (!pulled) {
          const answered = new Promise<void>((resolve) => waiting.push(resolve));
          detach();
          subscribe();
          await answered;
        }
        await push();
        // An edit made while an earlier push was on its way
        if (sendable().length) await push();
      };
      await Promise.race([work(), limit]);
      const left = countChanges(pending());
      return { ok: left === 0, pending: left };
    },
    stop,
  };
}

/* ---------- Signing in, out, and moving data ---------- */

/** Things that belong to this screen, carried over when the planner is swapped. */
function keepDevice(next: PlannerState, from: PlannerState): PlannerState {
  const { theme, weather, flashcardIndex, focusTimer } = from;
  return { ...next, theme, weather, flashcardIndex, focusTimer };
}

/** What was changed from `before` to `after`, as text that can wait in storage and be added to a later planner. */
export function differenceOf(before: PlannerState, after: PlannerState): string {
  const [a, b] = [toDocs(before), toDocs(after)];
  const names = diffDocs(a, b).map((c) => c.doc);
  const of = (docs: Docs): Docs => Object.fromEntries(names.map((n) => [n, docs[n] ?? {}]));
  const device = (["theme", "weather", "flashcardIndex", "focusTimer"] as const).filter((k) => before[k] !== after[k]);
  return JSON.stringify({ before: of(a), after: of(b), device: Object.fromEntries(device.map((k) => [k, after[k]])) });
}

/** `state` with such a difference. As it is when the text cannot be read. */
export function withDifference(state: PlannerState, text: string): PlannerState {
  try {
    const { before, after, device } = JSON.parse(text) as { before: Docs; after: Docs; device: Partial<PlannerState> };
    const next = plannerFrom(mergeDocs(before, toDocs(state), after), { ...state, ...device });
    return next ?? state;
  } catch {
    return state;
  }
}

/** Runs `work` while no other window of this browser is in its own. */
export type Turn = <T>(work: () => T) => Promise<T>;
const atOnce: Turn = async (work) => work();

/**
 * Starts the copy of a user, unless another window has started it meanwhile: then that
 * one is taken and nothing is written. Null when the browser's storage refuses.
 */
export function firstCopy(store: Store, uid: string, state: PlannerState, base: Docs, cursor: Cursor | null) {
  const there = readUserCopy(store, uid, toKey(new Date()));
  if (there) return { state: there, there: true };
  return saveUserCopy(store, uid, state, base, cursor) ? { state, there: false } : null;
}

/**
 * What to do when someone signs in on a device with no copy of theirs: open
 * what the cloud has, or ask before anything is uploaded. `there`: another window
 * opened it while this one waited for the server.
 */
export async function openAccount(
  remote: Remote,
  store: Store,
  uid: string,
  device: PlannerState,
  usage: ReturnType<typeof createUsage>,
  turn: Turn = atOnce,
): Promise<{ kind: "cloud"; state: PlannerState; there?: true } | { kind: "empty" }> {
  const { docs, newest } = await remote.fetchAll();
  // A query that finds nothing still costs one read
  const inDays = Object.keys(docs).filter((name) => name.startsWith("days/")).length;
  usage.add(Math.max(1, inDays) + Math.max(1, Object.keys(docs).length - inDays), 0);
  return turn(() => {
    if (!Object.keys(docs).length) {
      const there = readUserCopy(store, uid, toKey(new Date()));
      return there ? { kind: "cloud", state: there, there: true } : { kind: "empty" };
    }
    const state = plannerFrom(docs, keepDevice(createEmptyState(device.currentDate), device));
    if (!state) throw new Error("unreadable");
    const found = firstCopy(store, uid, state, docs, newest);
    return found?.there ? { kind: "cloud", state: found.state, there: true } : { kind: "cloud", state };
  });
}

/**
 * The planner a new account starts with. Today's water stays with the guest planner:
 * that copy lives on, and the same glasses in both would count twice.
 */
export function firstPlanner(choice: "bring" | "fresh", device: PlannerState): PlannerState {
  return choice === "bring"
    ? { ...device, waterGlasses: 0, waterLastTime: "" }
    : keepDevice(createEmptyState(device.currentDate), device);
}

export const exportPlanner = (state: PlannerState) => JSON.stringify(state, null, 2);

/** Checks a downloaded file and keeps a copy of `current` before it is replaced. */
export function importPlanner(
  json: string,
  store: Store,
  current: PlannerState,
  uid: string | null,
): { ok: true; state: PlannerState } | { ok: false; error: string } {
  const no = (error: string) => ({ ok: false as const, error });
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(json);
  } catch {
    return no("That file is not a Dayfold backup.");
  }
  if (!parsed || typeof parsed !== "object" || !isDateKey(parsed.currentDate) || parsed.schemaVersion !== 3) {
    return no(
      typeof parsed?.schemaVersion === "number" && parsed.schemaVersion > 3
        ? "That backup is from a newer version of Dayfold."
        : "That file is not a Dayfold backup.",
    );
  }
  const { state, lost } = validateState(parsed, createEmptyState(parsed.currentDate as string));
  if (lost) return no("Part of that file could not be read, so nothing was changed.");
  const saved = uid
    ? backUpBeforeReset(store, current, `${userKey(uid)}:before_reset`)
    : backUpBeforeReset(store, current);
  if (!saved) return no("A backup of the current planner could not be saved, so nothing was changed.");
  // A backup from before the choices and the extras says nothing about them, so the ones here stay
  const next = keepDocs(
    keepBudget(
      stickyAfterRestore(state, current, () => `sk-${Date.now()}-${Math.random().toString(36).slice(2)}`),
      current,
    ),
    current,
  );
  return { ok: true, state: keepDevice(settle(next, new Date(), toKey), current) };
}
