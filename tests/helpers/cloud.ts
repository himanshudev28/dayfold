/*
 * A Firestore-like server in memory and devices running the real engine against
 * it. Nothing reaches a device until the test delivers it, so every ordering of
 * snapshots, commits and answers can be played out.
 */
import * as sync from "../../src/lib/cloud/sync";
import { applyChanges, type DocChange, type Docs } from "../../src/lib/cloud/merge";
import { toDocs } from "../../src/lib/cloud/shape";
import { rollTo } from "../../src/lib/day";
import { createEmptyState } from "../../src/lib/seed";
import type { PlannerState, TaskItem } from "../../src/lib/types";

export type Seen = Record<string, number>;
export interface ServerDoc { doc: Docs[string]; seen: Seen }
type Build = (server: Record<string, ServerDoc | null>) => (DocChange & { seen: Seen })[];
const FOLDERS = ["days", "data"] as const;
type Folder = (typeof FOLDERS)[number];

export const micro = async () => { for (let i = 0; i < 40; i++) await null; };

export function createServer() {
  const server = {
    docs: {} as Docs,
    seen: {} as Record<string, Seen>,
    at: {} as Record<string, number>,
    clock: 1_000_000_000,
    /** Documents written, one per document per commit. */
    written: [] as string[],
    /** Makes the server refuse a commit that touches these documents. */
    reject: null as null | ((names: string[]) => { code: string } | null),
    attempts: [] as string[][],
    apply(changes: DocChange[], seen: Record<string, Seen> = {}) {
      server.docs = applyChanges(server.docs, changes);
      server.clock += 1000;
      for (const { doc } of changes) {
        server.at[doc] = server.clock;
        server.written.push(doc);
        if (seen[doc]) server.seen[doc] = seen[doc];
      }
    },
    read(name: string): ServerDoc | null {
      return name in server.docs
        ? { doc: structuredClone(server.docs[name]), seen: { ...server.seen[name] } }
        : null;
    },
    check(names: string[]) {
      server.attempts.push(names);
      const error = server.reject?.(names);
      if (error) throw error;
    },
    newest(folder: Folder) {
      const times = Object.keys(server.at).filter((n) => n.startsWith(`${folder}/`)).map((n) => server.at[n]);
      return times.length ? Math.max(...times) : null;
    },
  };
  return server;
}
export type Server = ReturnType<typeof createServer>;

export function memory() {
  const data = new Map<string, string>();
  const store = {
    data,
    /** Writes for which this answers true throw, as a full disk does. */
    full: null as null | ((key: string) => boolean),
    /** After this many more writes the app is gone: nothing else reaches storage. */
    crashIn: null as number | null,
    dead: false,
    getItem: (k: string) => data.get(k) ?? null,
    setItem(k: string, v: string) {
      if (store.dead) return;
      if (store.full?.(k)) throw new Error("QuotaExceededError");
      data.set(k, v);
      if (store.crashIn !== null && --store.crashIn <= 0) store.dead = true;
    },
    removeItem: (k: string) => void data.delete(k),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() { return data.size; },
  };
  return store;
}

interface Op { run(): void; answer(error?: unknown): void; applied: boolean; names: string[] }
interface Listener {
  since: Record<Folder, number | null>;
  on: (batch: never) => void;
  onError: (error: unknown) => void;
  alive: boolean;
  delivered: Record<string, number>;
  answered: Set<Folder>;
}

/** What the store does with a signed-in planner. */
export function persistUser(store: ReturnType<typeof memory>, state: PlannerState, uid = "u") {
  const save = (sync as { saveUserState?: (...a: unknown[]) => unknown }).saveUserState;
  try {
    if (save) save(store, uid, state);
    else store.setItem(sync.userKey(uid), JSON.stringify(state));
  } catch {
    // a full disk: the store reports it and goes on
  }
}

export function createClient(server: Server, first: PlannerState, store = memory(), advance?: () => Promise<unknown>) {
  const uid = "u";
  const client = {
    store,
    state: first,
    today: first.currentDate,
    online: true,
    visible: true,
    dirty: false,
    listeners: [] as Listener[],
    ops: [] as Op[],
    listens: 0,
    reads: 0,
    report: null as sync.SyncReport | null,
    engine: null as unknown as ReturnType<typeof sync.createSync>,

    boot() {
      client.listeners = [];
      client.ops = [];
      store.dead = false;
      store.crashIn = null;
      const copy = sync.readUserCopy(store, uid, client.today);
      if (!copy) throw new Error("copy unreadable");
      client.state = copy;
      const epoch = client.ops;
      client.engine = sync.createSync({
        uid,
        store,
        usage: {
          get: () => ({}) as never,
          add: (reads: number) => { client.reads += reads; },
          exceeded: () => false,
        },
        host: {
          get: () => client.state,
          set: (next) => { client.state = next; client.dirty = true; },
          online: () => client.online,
          visible: () => client.visible,
          report: (r) => { client.report = r; },
        },
        remote: {
          listen(since: unknown, on: never, onError: (e: unknown) => void) {
            client.listens += 1;
            const listener: Listener = {
              since: (since !== null && typeof since === "object"
                ? since
                : { days: since, data: since }) as Listener["since"],
              on, onError, alive: true, delivered: {}, answered: new Set(),
            };
            client.listeners.push(listener);
            return () => { listener.alive = false; };
          },
          write: (changes: DocChange[]) =>
            queue(changes.map((c) => c.doc), () => server.apply(changes)),
          transact: (names: string[], build: Build) =>
            queue(names, () => {
              const writes = build(Object.fromEntries(names.map((n) => [n, server.read(n)])));
              server.apply(
                writes.filter((w) => w.changes.length),
                Object.fromEntries(writes.map((w) => [w.doc, w.seen])),
              );
            }),
          async fetchAll() {
            return { docs: structuredClone(server.docs), newest: { days: server.newest("days"), data: server.newest("data") } };
          },
        } as never,
      });
      function queue(names: string[], commit: () => void) {
        return new Promise<void>((resolve, reject) => {
          if (client.ops !== epoch || store.dead) return; // a dead app sends nothing
          client.ops.push({
            names,
            applied: false,
            run: () => { server.check(names); commit(); },
            answer: (error) => (error ? reject(error) : resolve()),
          });
        });
      }
      client.engine.start();
      client.roll(client.today);
    },

    /** The persist effect, then the engine's. */
    commit() {
      client.dirty = false;
      persistUser(store, client.state);
      client.engine.changed();
    },
    edit(change: (s: PlannerState) => PlannerState) {
      client.state = change(client.state);
      client.commit();
    },
    roll(day: string) {
      client.today = day;
      const next = rollTo(client.state, day);
      if (next !== client.state) {
        client.state = next;
        client.commit();
      }
    },

    /** Which documents one query would report now. */
    due(listener: Listener, folder: Folder) {
      return Object.keys(server.docs).filter(
        (n) =>
          n.startsWith(`${folder}/`) &&
          server.at[n] !== listener.delivered[n] &&
          (listener.since[folder] === null || server.at[n] > listener.since[folder]!),
      );
    },
    /** Tells a listener what these queries have for it, in one go. */
    deliver(listener: Listener, ...folders: Folder[]) {
      const docs: Docs = {};
      const seen: Record<string, Seen> = {};
      const newest: Partial<Record<Folder, number>> = {};
      let news = false;
      /* Firestore shows all of a client's listeners one moment of the server, so
         a query that has answered before also passes on what changed since */
      const behind = [...listener.answered].filter((f) => !folders.includes(f));
      for (const folder of [...folders, ...behind]) {
        const names = client.due(listener, folder);
        if (names.length || !listener.answered.has(folder)) news = true;
        listener.answered.add(folder);
        for (const name of names) {
          docs[name] = structuredClone(server.docs[name]);
          seen[name] = { ...server.seen[name] };
          listener.delivered[name] = server.at[name];
          newest[folder] = Math.max(newest[folder] ?? 0, server.at[name]);
        }
      }
      if (news) listener.on({ docs, seen, newest, synced: listener.answered.size === 2 } as never);
    },
    async snap(...folders: Folder[]) {
      for (const listener of client.listeners.filter((l) => l.alive)) client.deliver(listener, ...folders);
      await micro();
      if (client.dirty) client.commit();
    },
    async pull() {
      // The first answers come separately; later changes reach both queries at once
      if (client.listeners.some((l) => l.alive && l.answered.size === 2)) await client.snap(...FOLDERS);
      else for (const folder of FOLDERS) await client.snap(folder);
    },
    /** The server takes the oldest waiting commit, but the answer is not delivered. */
    serverGets() {
      const op = client.ops.find((o) => !o.applied);
      if (!op) return;
      op.run();
      op.applied = true;
    },
    /** Commits and answers everything waiting, including what that sets off. */
    async ack() {
      for (let i = 0; i < 100 && client.ops.length; i += 1) {
        const op = client.ops.shift()!;
        try {
          if (!op.applied) op.run();
          op.answer();
        } catch (error) {
          op.answer(error);
        }
        await micro();
        if (client.dirty) client.commit();
      }
    },
    /** Lets the push delay pass. */
    async push() {
      client.engine.wake();
      await advance?.();
    },
    async sync() {
      await client.pull();
      await client.push();
      await client.ack();
      await client.pull();
    },
    async hide() {
      client.visible = false;
      client.engine.wake();
      await micro();
    },
    show() {
      client.visible = true;
      client.engine.wake();
    },
    connect(on: boolean) {
      client.online = on;
      client.engine.wake();
    },
  };
  return client;
}
export type Client = ReturnType<typeof createClient>;

/** A cloud holding `over` on top of an empty planner, and devices that have it. */
export function createCloud(over: Partial<PlannerState> = {}, today = "2027-03-10") {
  const server = createServer();
  const first: PlannerState = { ...createEmptyState(today), ...over };
  server.apply(diffAll(toDocs(first)));
  return {
    server,
    first,
    device(advance?: () => Promise<unknown>) {
      const store = memory();
      const cursor = "saveUserState" in sync
        ? { days: server.newest("days"), data: server.newest("data") }
        : server.clock;
      sync.saveUserCopy(store, "u", structuredClone(first), structuredClone(server.docs), cursor as never);
      const client = createClient(server, structuredClone(first), store, advance);
      client.boot();
      return client;
    },
  };
}

const diffAll = (docs: Docs): DocChange[] =>
  Object.entries(docs).map(([doc, value]) => ({
    doc,
    changes: Object.entries(value).map(([key, v]) => ({ path: [key], value: v })),
  }));

export const task = (id: string, extra: Partial<TaskItem> = {}): TaskItem => ({
  id, title: id, category: "Work", duration: "1m", done: false, starred: false, ...extra,
});
const change = (id: string, patch: Partial<TaskItem>) => (s: PlannerState) => ({
  ...s,
  tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
});
export const tick = (id: string) => change(id, { done: true });
export const star = (id: string) => change(id, { starred: true });
export const addTask = (id: string) => (s: PlannerState) => ({ ...s, tasks: [...s.tasks, task(id)] });
/** Documents on the server holding this task, open or done. */
export const holding = (server: Server, id: string) =>
  Object.entries(server.docs)
    .filter(([, v]) => (v.tasks as { items?: Record<string, unknown> } | undefined)?.items?.[id])
    .map(([name]) => name);
