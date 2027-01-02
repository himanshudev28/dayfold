/**
 * One window leads. Several windows of one browser can show the same planner, but
 * only one of them saves it, syncs it, moves it to the next day and credits the focus
 * timer. The others show what storage says. When each window synced for itself, six
 * glasses of water became twelve.
 *
 * The lead goes to the window in use. An edit made in another one shows at once and
 * waits there until the lead has come: the old window saves, stops syncing and hands
 * over its planner, and the edit is made again on that. This is why every edit is a
 * function of the planner, never a finished planner.
 *
 * The lead is a Web Lock. A window that does not answer has its lock stolen, and is
 * not told before it wakes. So the leading window also puts its name in storage, the
 * fence, which everyone reads before writing. And every saved planner says which saves
 * of which windows are in it. A window that lost the lead without knowing finds out
 * from that what was passed over, and makes those edits again.
 *
 * A page that must go while its edits still wait leaves them beside the planner, as a
 * difference. The leading window adds each of those once, and clears it.
 *
 * No React here, and no sync: those are reached through `LeadHost`.
 */
import type { Store } from "./persist";
import type { PlannerState } from "./types";

export type Edit = (state: PlannerState) => PlannerState;
/** Goes with every save: the window that made it, the last save of each window that is in it, and which lead it was. */
export type Mark = [by: string, has: Record<string, number>, term: number];

/** How long a window may take to answer before the lead is taken from it. */
export const PATIENCE = 1000;
/** An answer this old reached a window that had been asleep: others may have led since. */
const STALE = PATIENCE / 2;
/** Time for news that is waiting here to come in. A window that was asleep has a pile of it. */
const BACKLOG = 100;
/** How long an edit is remembered once it was saved. Long, since a window may sleep in between. */
const RECENT = 10 * 60 * 1000;
/** Windows named in a mark. Those that saved last: one that saves goes to the end, and the first drop off. */
const MAX_WINDOWS = 40;

export const leadKey = (key: string) => `${key}:lead`;
/** Edits left behind by a page that had to go before the lead came, one entry each time. */
const leftKey = (key: string) => `${key}:left:`;

/** Written first in the record, so it is found without reading the whole planner. */
const MARK = /^\{"mark":(\["\w+",\{[^{}]*\},\d+\])/;
export function markOf(raw: string | null | undefined): Mark | null {
  const found = raw ? MARK.exec(raw) : null;
  try {
    return found && (JSON.parse(found[1]) as Mark);
  } catch {
    return null;
  }
}
/** True when everything in `b` is in `a` too. */
const covers = (a: Mark[1], b: Mark[1]) => Object.entries(b).every(([id, n]) => (a[id] ?? 0) >= n);
/** True when `a` is to be gone on from, not `b`: a later lead, or more of the same one. */
function newer(a: string | null, b: string | null) {
  const [x, y] = [markOf(a), markOf(b)];
  // Without a mark it is an older Dayfold's, which knows no leads: what it stored is stored
  if (!x || !y) return b === null && x !== null;
  return x[2] > y[2] || (x[2] === y[2] && covers(x[1], y[1]) && !covers(y[1], x[1]));
}

/** In the saves of window `by` from this one up to, not with, that one. Null: and all later ones. */
type Span = [by: string, from: number, to: number | null];
interface Made {
  edit: Edit;
  as: string;
  n: number | null;
  at: number;
  /** Saves it was in before it had to be made again. Some window may still go on from one of those. */
  was?: Span[];
  /** What was ahead of it in the list of windows when it was first saved. */
  ahead?: Mark[1];
  /** It was left behind by another page, under this name. */
  note?: string;
}
const spans = ({ as, n, was = [] }: Made): Span[] => (n === null ? was : [...was, [as, n, null]]);
const within = (there: Mark[1], [by, from, to]: Span) => there[by] >= from && (to === null || there[by] < to);
/** As a line of text, in what a page leaves behind. */
const spansText = (x: Made) => spans(x).map(([by, from, to]) => `${by}:${from}-${to ?? ""}`).join(",");
const readSpans = (text: string): Span[] =>
  [...text.matchAll(/(\w+):(\d+)-(\d*)/g)].map(([, by, from, to]) => [by, Number(from), to ? Number(to) : null]);
type Channel = Pick<BroadcastChannel, "postMessage" | "close"> & { onmessage: ((e: MessageEvent) => void) | null };
type Message =
  | { ask: string; at: number }
  /** The lead is coming, but not just yet. */
  | { wait: string }
  /** `next` are others that have asked. */
  | { give: string; at: number; record: string; next: string[] }
  /** The leading window is not in view any more. */
  | { hidden: string }
  /** A window has let go, or knows a newer planner than storage has: `record`. */
  | { gone: string; record?: string };

export interface LeadEnv {
  store: Store & Pick<Storage, "key" | "length" | "removeItem">;
  /** Null where the browser has none: then every window leads. */
  locks: Pick<LockManager, "request"> | null;
  open(name: string): Channel | null;
}

/** The planner on screen and its sync. Every call must take effect at once. */
export interface LeadHost {
  apply(edit: Edit): void;
  /** Writes what is on screen, through `write`, and tells sync. False when it could not be stored. */
  save(): boolean;
  /** What `edits` do to that stored planner once `before` were made, as text. Null when it cannot be told. */
  difference(raw: string, before: Edit[], edits: Edit[]): string | null;
  /** That planner with such a difference added. */
  add(state: PlannerState, difference: string): PlannerState;
  /** Stops syncing and drops any write still waiting. */
  stop(): void;
  /** What is on screen with what was agreed with the server, as it would be stored. */
  record(mark: Mark): string;
  /** Puts a stored planner on screen, and takes over what goes with it. False when it cannot be read: then all stays as it was. */
  adopt(raw: string): boolean | void;
  /** The lead is here and the stored planner is on screen: brings it up to today, before the edits. */
  ready(): void;
  /** The edits are made: credits what ended meanwhile, starts syncing, and saves if what is on screen is not stored yet. */
  start(): void;
  visible(): boolean;
}

export type Lead = ReturnType<typeof createLead>;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const newId = () => Math.random().toString(36).slice(2, 12);

export function createLead(options: {
  /** The storage key of the planner. */
  key: string;
  env: LeadEnv;
  host: LeadHost;
}) {
  const { key, env, host } = options;
  const { store } = env;
  const id = newId();
  const name = `dayfold-lead:${key}`;

  let channel: Channel | null = null;
  let alone = !env.locks;
  let leading = alone;
  let closed = false;
  let release: (() => void) | null = null;
  let taking: Promise<boolean> | null = null;
  let asking = false;
  /** Waits for the leading window to hand over. */
  let waiting: { given(record: string | null): void; again(): void } | null = null;
  /** The last question ran out because this window slept, not because nobody answered. */
  let asleep = false;
  /** Windows that asked while this one was itself about to lead. */
  let asked: string[] = [];
  let later: ReturnType<typeof setTimeout> | null = null;
  /**
   * The newest planner this window has seen. Storage can be behind: late, or written over
   * by a window that woke and did not know yet that it had lost the lead.
   */
  let best: string | null = null;
  /** The planner last told to others because storage had an older one, and how things stood then. */
  let told: unknown[] = [];

  /**
   * The edits made here, until they are old: each was saved here as save `n`, or left behind
   * under the name `as`. While `n` is null it waits. Whether one has to be made again is only
   * decided when the lead comes, by the planner this window then goes on from.
   */
  let mine: Made[] = [];
  /** The last save of this window whose edits are no longer remembered. */
  let forgotten = 0;
  /** What a planner must have for this lead to go on from it: nothing was sent that it does not know of. */
  let floor: Mark[1] = {};
  /** What is in the planner on screen. */
  let has: Mark[1] = {};
  let saves = 0;
  /** This lead has written the planner. */
  let wrote = false;
  let fenced = false;
  /** Leads are numbered. The highest seen, and this window's last. */
  let seen = 0;
  let term = 0;
  /** When this lead began. */
  let since = 0;

  const stored = () => store.getItem(key);
  const keep = (raw: string | null | undefined) => {
    if (raw && newer(raw, best)) best = raw;
  };
  const latest = () => {
    const raw = stored();
    return raw !== null && newer(best, raw) ? best : raw;
  };
  const post = (message: Message) => channel?.postMessage(message);
  const markNow = (): Mark => [id, has, term];
  const see = (fence: string | null) => {
    const [, n, by] = /^(\d+):(\w+)$/.exec(fence ?? "") ?? [];
    seen = Math.max(seen, Number(n ?? 0));
    return by;
  };
  const fence = () => see(store.getItem(leadKey(key)));
  // What this page was opened with: storage may be written over before the lead comes
  keep(stored());

  function sign() {
    wrote = false;
    since = Date.now();
    fence();
    // By the clock, so that it is later than a lead this window has not heard of yet
    term = seen = Math.max(seen + 1, Date.now());
    put();
  }
  function put() {
    try {
      store.setItem(leadKey(key), `${term}:${id}`);
      fenced = true;
    } catch {
      fenced = false; // no room even for this: the lock has to do
    }
  }

  /** True while this window may write. Reads the fence, so it is also right just after waking. */
  function holds(): boolean {
    if (!leading || alone || !fenced) return leading;
    const by = fence();
    if (seen > term) lost();
    else if (by !== id) put(); // an earlier lead's, that landed later
    return leading;
  }

  /** True when a planner that has the saves in `there` is without this edit. */
  function lacks(there: Mark[1] | undefined, x: Made) {
    if (!there) return x.n === null; // an older Dayfold's, made from what was stored
    if ((x.note && there[x.note]) || spans(x).some((span) => within(there, span))) return false;
    if (x.n === null || there[x.as] !== undefined) return true;
    // Its window is not in the list. It can only have dropped off a full one, and after all that were ahead of it
    if (Object.keys(there).length < MAX_WINDOWS) return true;
    return Object.entries(x.ahead ?? {}).some(([by, n]) => there[by] === n) || Date.now() - x.at < RECENT;
  }
  /** The edits made here that are not in `raw`, nor known to be on their way into it. */
  function missing(raw: string | null) {
    const mark = markOf(raw);
    // What is stored is not from a later lead yet, so it says nothing about what that one had
    const unknown = raw === null || (mark !== null && mark[2] <= term);
    return mine.filter((x) => {
      if (x.n !== null && (x.as === id ? unknown : store.getItem(leftKey(key) + x.as) !== null)) return false;
      return lacks(mark?.[1], x);
    });
  }

  /** Another window has the lead, by right or because this one did not answer. */
  function lost() {
    if (!leading || alone) return;
    leading = false;
    host.stop();
    release?.();
    release = null;
    follow();
  }

  /** Shows what storage says, unless something here still waits to be added to it. */
  function follow() {
    if (leading || closed) return;
    const raw = latest();
    if (missing(raw).length) return void take();
    if (!taking && raw !== null) adopt(raw);
    if (raw === null || raw === stored()) return;
    /* Storage has an older one, and a page that opens now knows no better. So tell, and put it
       right. Once: when storage is full it stays like this */
    const now = [raw, stored(), seen];
    if (now.every((x, i) => x === told[i])) return;
    told = now;
    post({ gone: id, record: raw });
    soon();
  }
  function adopt(raw: string): boolean {
    const mark = markOf(raw);
    seen = Math.max(seen, mark?.[2] ?? 0);
    if (host.adopt(raw) === false) return false;
    best = mark && raw;
    // A planner without a mark is an older Dayfold's, made from what was stored
    if (mark) [, has] = mark;
    return true;
  }

  function hold(how: LockOptions): Promise<boolean> {
    return new Promise((resolve) => {
      let mine: (() => void) | null = null;
      const failed = () => {
        if (!mine) {
          // Locks are refused here altogether: as if the browser had none
          alone = true;
          return resolve(true);
        }
        // Stolen. Only news if that is the lock now held
        if (release !== mine) return;
        release = null;
        lost();
      };
      try {
        env.locks!
          .request(name, how, (lock) => {
            if (!lock || closed) return resolve(false);
            return new Promise<void>((done) => {
              release?.();
              release = mine = () => done();
              resolve(true);
            });
          })
          .catch(failed);
      } catch {
        failed();
      }
    });
  }

  /** The lead is here. `given` is the planner as the window before handed it over. */
  function won(given: string | null) {
    keep(given);
    const raw = latest() ?? given;
    begin(raw);
    const [next, ...rest] = asked.splice(0);
    if (next) give(next, rest);
    else hidden();
  }
  /** This window leads and may be out of view. Then it does not listen to the server, so one that can be seen takes over. */
  function hidden() {
    if (!host.visible() && !alone && holds()) post({ hidden: id });
  }
  /** Goes on from that stored planner as the leading window, with what it lacks of the edits made here. */
  function begin(from: string | null) {
    // One that cannot be read leaves on screen what is there, with the edits
    const raw = from !== null && adopt(from) ? from : null;
    leading = true;
    if (!alone) sign();
    floor = has;
    host.ready();
    const { found, left } = collect();
    const before = has;
    mine = mine.map((x) => {
      if (!lacks(raw !== null && !markOf(raw) ? undefined : before, x)) return x;
      // With nothing to go on from, all there is is on screen, the edits too
      if (raw !== null) host.apply(x.edit);
      if (x.note) has = { ...has, [x.note]: 1 };
      const was: Span[] = x.n === null ? (x.was ?? []) : [...(x.was ?? []), [x.as, x.n, x.as === id ? saves + 1 : null]];
      return { ...x, as: id, n: null, was };
    });
    mine.push(...left);
    if (found.length || mine.some((x) => x.n === null) || from !== stored()) clear(found);
    host.start();
  }
  function collected() {
    const { found, left } = collect();
    mine.push(...left);
    if (found.length) clear(found);
  }
  function clear(found: string[]) {
    if (host.save()) found.forEach((at) => store.removeItem(at));
  }
  /** Adds what pages that had to go have left. Returns where it was, to clear once it is saved, and the edits. */
  function collect() {
    const found: string[] = [];
    const left: Made[] = [];
    const at = leftKey(key);
    for (let i = 0; !alone && i < store.length; i += 1) {
      const k = store.key(i);
      if (k?.startsWith(at)) found.push(k);
    }
    for (const k of found) {
      const note = k.slice(at.length);
      const [, was, difference] = /^([\w:,-]*)\n([^]*)$/.exec(store.getItem(k) ?? "") ?? [];
      if (has[note] || !difference || !/^\w+$/.test(note)) continue;
      // The edits in it had been saved before: they may have been passed on after all
      const before = readSpans(was);
      if (!before.some((span) => within(has, span))) {
        const edit: Edit = (state) => host.add(state, difference);
        host.apply(edit);
        // What this window left itself, before it slept, it still has
        if (!mine.some((x) => x.as === note)) left.push({ edit, as: id, n: null, at: 0, was: before, note });
      }
      has = { ...has, [note]: 1 };
    }
    return { found, left };
  }
  /**
   * A planner that came in late, while this window had already gone on without it. Goes on
   * from that one after all if it has more, and nothing was sent that it does not know of.
   */
  function news(raw: string): boolean {
    const mark = markOf(raw);
    if (!mark || covers(has, mark[1])) return false;
    // All that cannot be made again here must be in it
    const again = new Set([id, ...mine.flatMap((x) => [x.as, x.note])]);
    const others = Object.fromEntries(Object.entries(has).filter(([name]) => !again.has(name)));
    if (!covers(mark[1], others) || !covers(mark[1], floor) || (mark[1][id] ?? 0) < forgotten) return false;
    host.stop();
    begin(raw);
    return true;
  }
  /** One edit, by the leading window. */
  function made(edit: Edit) {
    host.apply(edit);
    if (!alone) mine.push({ edit, as: id, n: null, at: 0 });
  }

  /** Save, stop syncing, hand over, let go: in this order, or both would sync the same edit. */
  function give(to: string, next: string[] = []) {
    if (!host.save()) written();
    host.stop();
    const record = host.record(markNow());
    keep(record); // when it could not be stored, this is the only one there is
    post({ give: to, at: Date.now(), record, next });
    leading = false;
    // The other takes the lock from here, so no third window gets in between
    const mine = release;
    setTimeout(() => {
      if (mine && release === mine && !leading) letGo();
    }, PATIENCE);
  }
  /** Notes that what is on screen now is save number so much of this window. */
  function written(mark = next()) {
    [, has] = mark;
    saves = has[id];
    wrote = true;
    const now = Date.now();
    const { [id]: own, ...ahead } = has;
    void own;
    for (const x of mine) if (x.n === null) [x.n, x.at, x.ahead] = [saves, now, x.ahead ?? ahead];
    const old = mine.filter((x) => now - x.at >= RECENT);
    forgotten = Math.max(forgotten, ...old.filter((x) => x.as === id).map((x) => x.n!));
    mine = mine.filter((x) => !old.includes(x));
  }
  function next(): Mark {
    const { [id]: mine, ...others } = has;
    void mine;
    return [id, { ...Object.fromEntries(Object.entries(others).slice(1 - MAX_WINDOWS)), [id]: saves + 1 }, term];
  }

  /** Asks the leading window for its planner. Null when it does not answer in time. */
  const question = () =>
    new Promise<string | null>((resolve) => {
      let timer: ReturnType<typeof setTimeout>;
      let from = Date.now();
      asleep = false;
      const given = (record: string | null) => {
        clearTimeout(timer);
        waiting = null;
        resolve(record);
      };
      const again = () => {
        clearTimeout(timer);
        from = Date.now();
        timer = setTimeout(() => {
          asleep = Date.now() - from > PATIENCE + STALE;
          given(null);
        }, PATIENCE);
      };
      waiting = { given, again };
      again();
      post({ ask: id, at: Date.now() });
    });

  async function get(ask: boolean): Promise<boolean> {
    for (let tries = 0; !closed; tries += 1) {
      /* A window can fall asleep at any of these waits. What it then finds on waking is
         old: other windows may have led meanwhile. So it starts again, which gives the
         news that is waiting for it time to come in */
      let from = Date.now();
      const slept = (most = STALE) => tries < 5 && Date.now() - from > most;
      const giveBack = async () => {
        release?.();
        release = null;
        await pause(50);
      };
      /* No window has told this one how things stand, so what it knows may be old. False
         when it slept, or lost the lock meanwhile */
      const caughtUp = async () => {
        if (!alone && stored() !== null) await pause(BACKLOG);
        // Someone led after what is stored here was saved: another window may know more
        fence();
        if (!alone && stored() !== null && (markOf(latest())?.[2] ?? 0) < seen) await pause(3 * BACKLOG);
        return !slept(STALE + 4 * BACKLOG) && (alone || release !== null);
      };
      if (await hold({ ifAvailable: true })) {
        if (!(await caughtUp()) && !closed && tries < 5) {
          await giveBack();
          continue;
        }
        if (closed || !(alone || release)) return false;
        won(null);
        return true;
      }
      if (!ask || closed) return false;
      const given = await question();
      if (closed) return false;
      if (given === null && asleep) {
        asleep = false;
        continue;
      }
      from = Date.now();
      if (!(await hold({ steal: true })) || closed) return false;
      if ((given === null ? !(await caughtUp()) : slept()) && !closed && tries < 5) {
        await giveBack();
        continue;
      }
      if (closed || !(alone || release)) return false;
      won(given);
      return true;
    }
    return false;
  }
  function run(ask: boolean) {
    asking = ask;
    const mine = get(ask).finally(() => {
      if (taking === mine) taking = null;
      asked = []; // without the lead there is nothing to pass on, and later it would be old news
      follow(); // what came in meanwhile, if another window has it
    });
    return (taking = mine);
  }

  /** Takes the lead, from whoever has it. */
  function take(): Promise<boolean> {
    if (closed) return Promise.resolve(false);
    if (holds()) return Promise.resolve(true);
    // What is on its way may be only a try
    return !taking ? run(true) : asking ? taking : taking.then(take);
  }
  /** Takes the lead only when no window has it. */
  function join(): Promise<boolean> {
    if (closed) return Promise.resolve(false);
    if (holds()) return Promise.resolve(true);
    return taking ?? run(false);
  }

  /** Takes the lead if none has it, now or in a moment: a page that closes keeps its lock until it is quite gone. */
  function soon() {
    if (later) return;
    later = setTimeout(() => {
      later = null;
      void join();
    }, 500);
    // A hidden window does not listen to the server, so one that can be seen goes first
    if (host.visible()) void join();
  }

  function hear(message: Message) {
    if (closed) return;
    // A planner from a later lead: then this window has lost its own, and learns of it by this
    if ("record" in message) seen = Math.max(seen, markOf(message.record)?.[2] ?? 0);
    if ("ask" in message) {
      if (Date.now() - message.at > PATIENCE) return; // it has helped itself since, or is gone
      if (holds()) give(message.ask);
      else if (taking) {
        asked = [...new Set([...asked, message.ask])];
        post({ wait: message.ask });
      }
    } else if ("wait" in message) {
      if (message.wait === id) waiting?.again();
    } else if ("hidden" in message) {
      if (!holds() && host.visible()) void take();
    } else if ("give" in message) {
      const { give: to, at, record, next } = message;
      // Also when it is for another, or too late: its window may be gone, and this the only word of it
      if (holds()) news(record);
      else keep(record);
      if (next.includes(id)) waiting?.again();
      if (to !== id || !waiting) return;
      fence();
      if (Date.now() - at > STALE) {
        asleep = true;
        waiting.given(null);
      } else if ((markOf(record)?.[2] ?? 0) >= seen) {
        asked = [...new Set([...next, ...asked])].filter((x) => x !== id);
        waiting.given(record);
      } // else from a window that does not know yet that it has lost the lead
    } else {
      if (holds()) {
        // Not to be gone on from, and storage not saved by this lead yet: save, so that all show the same again
        if (message.record && !news(message.record) && (markOf(stored())?.[2] ?? term) < term) host.save();
        return;
      }
      keep(message.record);
      if (missing(latest()).length) void take();
      else soon();
    }
  }

  /**
   * Leaves what waits here beside the planner, for a page that is going before the lead
   * has come. Not in it: the leading window may be saving or sending right now.
   */
  function leave() {
    if (leading || alone) return;
    const raw = latest();
    // What another page left and is not saved yet is still where that page put it
    const out = missing(raw).filter((x) => !x.note || x.n !== null);
    if (raw === null || !out.length) return;
    const before: Edit[] = [];
    const alike = new Map<string, Made[]>();
    for (const x of out) alike.set(spansText(x), [...(alike.get(spansText(x)) ?? []), x]);
    for (const [was, made] of alike) {
      const edits = made.map((x) => x.edit);
      const difference = host.difference(raw, before, edits);
      const as = newId();
      try {
        if (difference) store.setItem(leftKey(key) + as, `${was}\n${difference}`);
      } catch {
        continue; // no room: it waits here, for as long as the page lives
      }
      before.push(...edits);
      if (difference) for (const x of made) [x.was, x.as, x.n, x.at, x.ahead] = [spans(x), as, 1, Date.now(), x.ahead ?? has];
    }
    post({ gone: id });
  }
  function farewell() {
    const record = holds() ? host.record(markNow()) : undefined;
    keep(record);
    post({ gone: id, ...(record !== undefined && { record }) });
  }
  function letGo() {
    farewell();
    leading = false;
    release?.();
    release = null;
  }

  if (!alone) {
    channel = env.open(name);
    if (channel) channel.onmessage = (e) => hear(e.data as Message);
    else alone = leading = true;
  }

  return {
    id,
    holds,
    take,
    join,
    /** Makes an edit: at once on screen, and in storage as soon as this window leads. */
    edit(edit: Edit) {
      if (holds()) return made(edit);
      made(edit);
      void take();
    },
    /** Runs `put` if this window may write the planner. False when it may not, or `put` failed. */
    write(put: (mark?: Mark) => boolean): boolean {
      if (!holds()) return false;
      if (alone) return put();
      const mark = next();
      if (!put(mark)) return false;
      written(mark);
      return true;
    },
    /** Sync has noted what it is about to send, and saved that. */
    sending() {
      floor = has;
    },
    /**
     * For how long nothing should be sent yet. Two windows may have gone for the lead at the same
     * time. The one that loses it may not know yet, and the other would not know what was sent.
     */
    settling: () => (alone ? 0 : Math.min(PATIENCE, Math.max(0, since + PATIENCE - Date.now()))),
    /** Call when this window has gone out of view. Save first. */
    hidden,
    /**
     * Another window wrote this planner or the fence. True when that window runs a
     * Dayfold from before there was a lead: then its planner has to be taken.
     */
    heard(at: string, raw: string | null): boolean {
      if (closed) return false;
      if (at.startsWith(leftKey(key))) {
        // Not at once: right after waking, this may come in before the news that the lead is gone
        if (raw !== null) setTimeout(() => void (!closed && holds() && collected()), BACKLOG);
        return false;
      }
      if (at !== key && at !== leadKey(key)) return false;
      if (at === key) {
        keep(raw);
        seen = Math.max(seen, markOf(raw)?.[2] ?? 0);
      } else see(raw);
      if (!holds()) {
        if (raw !== null || at !== key) follow();
        return false;
      }
      if (at !== key || raw === null) return false;
      // With this window's own mark: that version does not know what it is, and passed it on
      const from = markOf(raw)?.[0];
      if (!from || from === id) return true;
      if (news(raw)) return false;
      // Late news of a planner this one goes on from, or a window that did not know it had lost
      const mark = markOf(stored());
      if (mark && mark[0] !== id && (wrote || !covers(has, mark[1]))) host.save();
      return false;
    },
    /** The page is put aside: another window may go on. `take` or `join` when it is back. */
    freeze() {
      leave();
      if (alone || !holds()) return;
      host.save();
      host.stop();
      letGo();
    },
    /** The page is closing. Save first. The last push may go on until another window takes over. */
    going() {
      leave();
      if (!alone && holds()) farewell();
    },
    /** This window shows another planner from now on. Save and stop syncing first. */
    close() {
      if (closed) return;
      leave();
      if (!alone) letGo();
      // Signed out, perhaps in another window: this goes with the planner
      if (stored() === null) store.removeItem(leadKey(key));
      closed = true;
      leading = false;
      channel?.close();
    },
  };
}

/** This browser, as `createLead` needs it. Without locks (an old browser, or a page not on https) every window leads. */
export const browserEnv = (): LeadEnv => ({
  store: window.localStorage,
  locks: navigator.locks ?? null,
  open: (name) => (typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(name)),
});

/**
 * Runs `work` while no other window is in its own of the same name. With a pause first:
 * what that window stored may still be on its way here. A window that hangs is not waited for.
 */
export async function inTurn<T>(name: string, work: () => T): Promise<T> {
  if (typeof navigator === "undefined" || !navigator.locks) return work();
  const late = new AbortController();
  const timer = setTimeout(() => late.abort(), 3 * PATIENCE);
  let ran = false;
  try {
    return await navigator.locks.request(name, { signal: late.signal }, async () => {
      clearTimeout(timer);
      await new Promise((resolve) => setTimeout(resolve, 200));
      ran = true;
      return work();
    });
  } catch (error) {
    if (ran) throw error;
    return work(); // refused, or the other one never finished
  } finally {
    clearTimeout(timer);
  }
}
