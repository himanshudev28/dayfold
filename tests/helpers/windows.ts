/*
 * A browser with several windows, for `lead.ts`. Nothing a window does is seen by
 * another at once: storage writes, messages and locks each travel in their own
 * time, as they do between real windows. A window can stop answering, be frozen or
 * be closed. What reached a window meanwhile runs when it wakes, in an order that
 * is only kept within one kind. Needs fake timers.
 *
 * Every window runs the real lead, the real sync engine and the real storage code;
 * `Tab` is what store.tsx does around them.
 */
import { vi } from "vitest";
import { createLead, leadKey, type Lead, type LeadEnv } from "../../src/lib/lead";
import { createSync, differenceOf, ownerOf, readUserCopy, recordOf, saveUserState, withDifference, type Remote } from "../../src/lib/cloud/sync";
import { toKey } from "../../src/lib/dates";
import { settle } from "../../src/lib/day";
import { loadState, saveState } from "../../src/lib/persist";
import type { PlannerState } from "../../src/lib/types";
import { createWriter } from "../../src/lib/writer";
import type { Server } from "./cloud";

export type Edit = (s: PlannerState) => PlannerState;
type Kind = "timer" | "storage" | "message" | "lock" | "net";

export function rng(seed: number) {
  const next = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const pick = (a: number, b: number) => a + Math.floor(next() * (b - a + 1));
  return { next, pick, chance: (p: number) => next() < p };
}
export type Random = ReturnType<typeof rng>;

/** Who runs now, so a timer set by a window belongs to it. */
let current: Win | null = null;
const enter = (window: Win) => void (current = window);

/** The timers as they were, for what happens outside the windows. */
let plain: { set: typeof setTimeout; clear: typeof clearTimeout } | null = null;

function claimTimers() {
  if (plain) return;
  const { set, clear } = (plain = { set: globalThis.setTimeout, clear: globalThis.clearTimeout });
  globalThis.setTimeout = ((fn: () => void, ms?: number) => {
    const win = current;
    if (!win) return set(fn, ms);
    const timer = { gone: false, id: undefined as unknown };
    timer.id = set(() => win.run("timer", () => void (timer.gone || fn())), ms);
    return timer;
  }) as never;
  globalThis.clearTimeout = ((timer: { gone: boolean; id: never } | undefined) => {
    if (timer && typeof timer === "object" && "gone" in timer) {
      timer.gone = true;
      clear(timer.id);
    } else clear(timer as never);
  }) as never;
}
function releaseTimers() {
  current = null;
  if (!plain) return;
  globalThis.setTimeout = plain.set;
  globalThis.clearTimeout = plain.clear;
  plain = null;
}

export class World {
  disk = new Map<string, string>();
  windows: Win[] = [];
  private held = new Map<string, { win: Win; lose: () => void }>();

  constructor(readonly r: Random, readonly delay: [number, number]) {
    claimTimers();
  }
  restore() {
    releaseTimers();
  }
  /** Runs outside every window. */
  later(ms: number, fn: () => void) {
    plain!.set(fn, ms);
  }
  /** One direction between a window and the browser: late, but never out of order. */
  pipe() {
    let last = 0;
    return (fn: () => void) => {
      last = Math.max(last, Date.now() + this.r.pick(...this.delay));
      this.later(last - Date.now(), fn);
    };
  }
  async pass(ms: number) {
    current = null;
    await vi.advanceTimersByTimeAsync(ms);
    current = null;
  }

  lockOf(win: Win, name: string, options: { ifAvailable?: boolean; steal?: boolean }, cb: (lock: object | null) => unknown) {
    return new Promise<void>((resolve, reject) => {
      win.toLocks(() => {
        if (win.dead) return;
        const holder = this.held.get(name);
        if (holder && !options.steal) {
          win.fromLocks(() => win.run("lock", () => void Promise.resolve(cb(null)).then(() => resolve())));
          return;
        }
        if (holder) holder.lose();
        const mine = {
          win,
          lose: () => win.fromLocks(() => win.run("lock", () => reject(Object.assign(new Error("stolen"), { name: "AbortError" })))),
        };
        this.held.set(name, mine);
        win.fromLocks(() =>
          win.run("lock", () =>
            void Promise.resolve(cb({})).then(() =>
              win.toLocks(() => {
                if (this.held.get(name) === mine) this.held.delete(name);
                resolve();
              }),
            ),
          ),
        );
      });
    });
  }
  free(win: Win) {
    for (const [name, h] of this.held) if (h.win === win) this.held.delete(name);
  }
}

export class Win {
  awake = true;
  dead = false;
  cache: Map<string, string>;
  private waiting = new Map<string, number>();
  private tasks: { kind: Kind; fn: () => void }[] = [];
  channels = new Set<{ name: string; onmessage: ((e: { data: unknown }) => void) | null }>();
  onStorage: (key: string, value: string | null) => void = () => {};
  private toDisk: (fn: () => void) => void;
  private fromDisk: (fn: () => void) => void;
  private toOthers: (fn: () => void) => void;
  toLocks: (fn: () => void) => void;
  fromLocks: (fn: () => void) => void;

  constructor(readonly world: World) {
    this.cache = new Map(world.disk);
    [this.toDisk, this.fromDisk, this.toOthers, this.toLocks, this.fromLocks] = Array.from({ length: 5 }, () => world.pipe());
    world.windows.push(this);
  }
  run(kind: Kind, fn: () => void) {
    if (this.dead) return;
    if (!this.awake) return void this.tasks.push({ kind, fn });
    enter(this);
    fn();
  }
  /** What the person does in this window. Nothing when it does not answer: the click waits. */
  act(fn: () => void) {
    this.run("timer", fn);
  }
  sleep() {
    this.awake = false;
  }
  wake() {
    if (this.awake || this.dead) return;
    this.awake = true;
    const tasks = this.tasks.splice(0);
    const go = () => {
      if (this.dead || !this.awake) return void this.tasks.unshift(...tasks.splice(0));
      const kinds = [...new Set(tasks.map((t) => t.kind))];
      if (!kinds.length) return;
      const kind = kinds[this.world.r.pick(0, kinds.length - 1)];
      const [task] = tasks.splice(tasks.findIndex((t) => t.kind === kind), 1);
      this.run(task.kind, task.fn);
      this.world.later(0, go); // each is a task of its own
    };
    this.world.later(0, go);
  }
  die() {
    this.dead = true;
    // Gone for the browser a moment later, and after everything it still sent
    this.toLocks(() => this.world.free(this));
  }

  private write(key: string, value: string | null) {
    if ((this.cache.get(key) ?? null) === value) return;
    if (value === null) this.cache.delete(key);
    else this.cache.set(key, value);
    this.waiting.set(key, (this.waiting.get(key) ?? 0) + 1);
    this.toDisk(() => {
      if (value === null) this.world.disk.delete(key);
      else this.world.disk.set(key, value);
      for (const win of this.world.windows) {
        win.fromDisk(() => {
          if (win === this) return void win.waiting.set(key, win.waiting.get(key)! - 1);
          win.run("storage", () => {
            if (!win.waiting.get(key)) {
              if (value === null) win.cache.delete(key);
              else win.cache.set(key, value);
            }
            win.onStorage(key, value);
          });
        });
      }
    });
  }
  store = ((win: Win) => ({
    getItem: (k: string) => win.cache.get(k) ?? null,
    setItem: (k: string, v: string) => void (win.dead || win.write(k, v)),
    removeItem: (k: string) => void (win.dead || win.write(k, null)),
    key: (i: number) => [...win.cache.keys()][i] ?? null,
    get length() {
      return win.cache.size;
    },
  }))(this);

  env(): LeadEnv {
    return {
      store: this.store,
      locks: {
        request: (name: string, options: object, cb: (lock: object | null) => unknown) => this.world.lockOf(this, name, options, cb),
      } as never,
      open: (name) => {
        const channel = {
          name,
          onmessage: null as ((e: { data: unknown }) => void) | null,
          postMessage: (data: unknown) => {
            const copy = structuredClone(data);
            this.toOthers(() => {
              for (const win of this.world.windows) {
                if (win === this) continue;
                win.run("message", () => win.channels.forEach((c) => c.name === name && c.onmessage?.({ data: copy })));
              }
            });
          },
          close: () => void this.channels.delete(channel),
        };
        this.channels.add(channel);
        return channel;
      },
    };
  }
}

/** The server as one window reaches it. Reads, builds and commits each take their time. */
function remoteFor(tab: Tab, server: Server, net: number): Remote {
  const { win } = tab;
  const later = win.world.later.bind(win.world);
  const docsOf = (names: string[]) => Object.fromEntries(names.map((n) => [n, server.read(n)]));
  const wait = (ms: number, fn: () => void): void => later(ms, () => (tab.online() ? fn() : wait(200, fn)));
  return {
    listen(since, on) {
      let live = true;
      const told: Record<string, number> = {};
      let first = true;
      const look = () => {
        if (!live || win.dead) return;
        if (tab.online()) {
          const names = Object.keys(server.docs).filter((n) => {
            const from = since[n.startsWith("days/") ? "days" : "data"];
            return server.at[n] !== told[n] && (from === null || server.at[n] > from);
          });
          if (names.length || first) {
            first = false;
            const batch = {
              docs: Object.fromEntries(names.map((n) => [n, structuredClone(server.docs[n])])),
              seen: Object.fromEntries(names.map((n) => [n, { ...server.seen[n] }])),
              newest: Object.fromEntries(
                (["days", "data"] as const)
                  .map((f) => [f, Math.max(0, ...names.filter((n) => n.startsWith(`${f}/`)).map((n) => server.at[n]))] as const)
                  .filter(([, at]) => at),
              ),
              synced: true,
            };
            names.forEach((n) => (told[n] = server.at[n]));
            win.run("net", () => void (live && on(batch)));
          }
        }
        later(Math.max(60, net / 4), look);
      };
      later(net, look);
      return () => {
        live = false;
      };
    },
    transact(names, build) {
      return new Promise<void>((resolve, reject) => {
        const attempt = () => wait(net / 2, () => {
          const at = names.map((n) => server.at[n]);
          const found = docsOf(names);
          win.run("net", () => {
            const writes = build(found);
            wait(net / 2, () => {
              if (names.some((n, i) => server.at[n] !== at[i])) return attempt(); // changed meanwhile
              server.apply(writes.filter((w) => w.changes.length), Object.fromEntries(writes.map((w) => [w.doc, w.seen])));
              // Saved there, but the connection may go before the answer is here
              later(net / 4, () => win.run("net", () => (tab.online() ? resolve() : reject({ code: "unavailable" }))));
            });
          });
        });
        attempt();
      });
    },
    async fetchAll() {
      return { docs: structuredClone(server.docs), newest: { days: server.newest("days"), data: server.newest("data") } };
    },
  };
}

const today = () => toKey(new Date());

/** One window with Dayfold in it. */
export class Tab {
  win: Win;
  state!: PlannerState;
  lead!: Lead;
  engine: ReturnType<typeof createSync> | null = null;
  visible = true;
  connected = true;
  /** Times this window credited the focus timer or moved the day. */
  settled = 0;
  private writer: ReturnType<typeof createWriter>;
  private canSave = true;
  private stored: PlannerState | null = null;

  constructor(world: World, readonly key: string, private server: Server | null, private net = 200, visible = true) {
    this.win = new Win(world);
    this.visible = visible;
    this.writer = createWriter(() => this.persist());
    this.win.act(() => this.open());
  }
  online = () => this.connected;

  private open() {
    const { store } = this.win;
    const owner = ownerOf(this.key);
    const loaded = owner ? { state: readUserCopy(store, owner, today()), canSave: true } : loadState(store, today(), this.key);
    if (!loaded.state) throw new Error("copy unreadable");
    this.state = loaded.state;
    this.canSave = loaded.canSave;
    this.lead = createLead({
      key: this.key,
      env: this.win.env(),
      host: {
        apply: (fn) => void (this.state = fn(this.state)),
        difference: (record, before, edits) => {
          const stored = this.parse(record);
          const from = stored && before.reduce((s, fn) => fn(s), stored);
          return from && differenceOf(from, edits.reduce((s, fn) => fn(s), from));
        },
        add: withDifference,
        save: () => {
          this.changed();
          return this.flush();
        },
        stop: () => {
          this.writer.cancel();
          this.engine?.stop();
          this.engine = null;
        },
        record: (mark) => recordOf(store, this.key, this.state, mark),
        adopt: (record) => {
          const next = owner ? readUserCopy(store, owner, today(), record) : this.guest(record);
          if (next) this.stored = this.state = next;
          return next !== null;
        },
        ready: () => this.settle(),
        visible: () => this.visible,
        start: () => {
          this.settle();
          if (this.state !== this.stored) this.writer.schedule();
          this.startEngine();
        },
      },
    });
    this.win.onStorage = (key, value) => this.lead.heard(key, value);
    const tick = () => {
      this.check();
      setTimeout(tick, 60_000);
    };
    setTimeout(tick, 60_000);
    // A window opened while a focus timer runs watches for its end too
    const { endsAt } = this.state.focusTimer;
    if (endsAt !== null) setTimeout(() => this.check(), Math.max(0, endsAt - Date.now()) + 5);
    void (this.visible ? this.lead.take() : this.lead.join());
  }
  /** A guest planner another window stored. Null when it cannot be read: then the demo is not put in its place. */
  private guest(record: string) {
    const { state, problem } = loadState({ getItem: (k) => (k === this.key ? record : null), setItem() {} }, today(), this.key);
    return problem === null || problem === "repaired" ? state : null;
  }
  /** A stored planner, without taking over anything that goes with it. */
  private parse(record: string) {
    const owner = ownerOf(this.key);
    const raw = owner ? JSON.stringify((JSON.parse(record) as { state: unknown }).state) : record;
    return loadState({ getItem: (k) => (k === this.key ? raw : null), setItem() {} }, today(), this.key).state;
  }
  private wrote = false;
  private persist() {
    this.wrote = this.lead.write((mark) => {
      const owner = ownerOf(this.key);
      if (owner) return saveUserState(this.win.store, owner, this.state, mark);
      return this.canSave && saveState(this.win.store, { ...(mark && { mark }), ...this.state } as PlannerState, this.key);
    });
  }
  private flush() {
    this.wrote = true;
    this.writer.flush();
    return this.wrote;
  }
  private settle() {
    const next = settle(this.state, new Date(), toKey);
    if (next === this.state) return false;
    this.state = next;
    this.settled += 1;
    return true;
  }
  /** The clock: only the leading window credits a timer or moves the day. */
  check() {
    if (!this.lead.holds()) {
      if (settle(this.state, new Date(), toKey) !== this.state) void (this.visible ? this.lead.take() : this.lead.join());
      return;
    }
    if (this.settle()) this.changed();
  }
  private changed() {
    this.writer.schedule();
    this.engine?.changed();
  }
  private startEngine() {
    const owner = ownerOf(this.key);
    if (!owner || !this.server) return;
    this.engine?.stop();
    this.engine = createSync({
      uid: owner,
      remote: remoteFor(this, this.server, this.net),
      store: this.win.store,
      usage: { get: () => ({}) as never, add() {}, exceeded: () => false } as never,
      lead: this.lead,
      host: {
        get: () => this.state,
        set: (next) => void (this.state = next),
        online: this.online,
        visible: () => this.visible,
        report() {},
      },
    });
    this.engine.start();
  }

  edit(fn: Edit) {
    this.win.act(() => {
      // Two windows can be in view at once, and a click can come before the focus
      if (!this.visible) {
        this.visible = true;
        this.engine?.wake();
      }
      this.lead.edit(fn);
      if (this.lead.holds()) this.changed();
    });
  }
  /** A focus timer set here; whoever leads when it ends credits it. */
  timer(ms: number) {
    const endsAt = Date.now() + ms;
    this.edit((s) => ({ ...s, focusTimer: { ...s.focusTimer, endsAt, secondsLeft: ms / 1000 } }));
    for (const tab of Tab.of(this.win.world)) tab.win.act(() => void setTimeout(() => tab.check(), endsAt - Date.now() + 5));
  }
  focus() {
    this.win.act(() => {
      this.visible = true;
      void this.lead.take();
      this.engine?.wake();
    });
  }
  hide() {
    this.win.act(() => {
      this.visible = false;
      if (this.lead.holds()) this.flush();
      this.lead.hidden();
      this.engine?.wake();
    });
  }
  connect(on: boolean) {
    this.connected = on;
    this.win.act(() => this.engine?.wake());
  }
  /** The browser puts the page aside. */
  freeze() {
    this.hide();
    this.win.act(() => this.lead.freeze());
    this.win.sleep();
  }
  /** The window does not answer for a while: nothing tells it beforehand. */
  stall() {
    this.win.sleep();
  }
  wake() {
    this.win.wake();
    this.win.world.later(1, () => this.visible && this.focus());
  }
  close() {
    this.win.act(() => {
      this.visible = false;
      if (this.lead.holds()) this.flush();
      this.engine?.wake();
      this.lead.going();
    });
    this.win.die();
  }
  static all = new WeakMap<World, Tab[]>();
  static of = (world: World) => (Tab.all.get(world) ?? []).filter((t) => !t.win.dead);
  static open(...args: ConstructorParameters<typeof Tab>) {
    const tab = new Tab(...args);
    Tab.all.set(args[0], [...(Tab.all.get(args[0]) ?? []), tab]);
    return tab;
  }
}

export { leadKey };
