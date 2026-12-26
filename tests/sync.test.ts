/* Two or more devices against a server in memory. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rollTo, toggleHabit } from "../src/lib/day";
import { applyChanges, diffDocs, type DocChange, type Docs } from "../src/lib/cloud/merge";
import { toDocs } from "../src/lib/cloud/shape";
import {
  createSync, exportPlanner, firstPlanner, importPlanner, openAccount, PUSH_DELAY, readUserCopy,
  removeUserData, saveUserCopy, saveUserState, userKey, type Remote, type Seen, type SyncReport,
} from "../src/lib/cloud/sync";
import { createUsage, DAILY_LIMIT } from "../src/lib/cloud/usage";
import { BEFORE_RESET_KEY, saveState } from "../src/lib/persist";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";

const TODAY = "2026-12-26";

function server() {
  let docs: Docs = {};
  const at: Record<string, number> = {};
  const seen: Record<string, Seen> = {};
  let clock = 1_000_000;
  const listeners = new Set<(names: string[]) => void>();
  const newest = (names: string[]) => (names.length ? Math.max(...names.map((n) => at[n])) : null);
  const commit = (changes: DocChange[]) => {
    s.writes.push(changes);
    docs = applyChanges(docs, changes);
    clock += 1000;
    for (const c of changes) at[c.doc] = clock;
    if (!s.quiet) s.announce(changes.map((c) => c.doc));
  };
  const s = {
    get docs() { return docs; },
    writes: [] as DocChange[][],
    error: null as null | { code: string },
    /** While true, listeners are told nothing; `announce` tells them later. */
    quiet: false,
    announce(names: string[]) {
      listeners.forEach((send) => send(names));
    },
    /** A write by another device. */
    async other(changes: DocChange[]) {
      commit(changes);
    },
    remote(): Remote {
      return {
        listen(since, on, onError) {
          let live = true;
          const send = (names: string[]) => {
            if (!live) return;
            const of = (folder: string) => names.filter((n) => n.startsWith(`${folder}/`));
            on({
              docs: Object.fromEntries(names.map((n) => [n, structuredClone(docs[n])])),
              seen: Object.fromEntries(names.map((n) => [n, { ...seen[n] }])),
              newest: { days: newest(of("days")), data: newest(of("data")) },
              synced: true,
            });
          };
          queueMicrotask(() => {
            if (s.error) return onError(s.error);
            send(
              Object.keys(docs).filter((n) => {
                const from = since[n.split("/")[0] as keyof typeof since];
                return from === null || at[n] > from;
              }),
            );
          });
          listeners.add(send);
          return () => { live = false; listeners.delete(send); };
        },
        async transact(names, build) {
          if (s.error) throw s.error;
          const found = Object.fromEntries(
            names.map((n) => [n, n in docs ? { doc: structuredClone(docs[n]), seen: { ...seen[n] } } : null]),
          );
          const writes = build(found).filter((w) => w.changes.length);
          if (!writes.length) return;
          for (const w of writes) seen[w.doc] = w.seen;
          commit(writes);
        },
        async fetchAll() {
          if (s.error) throw s.error;
          const names = Object.keys(docs);
          return {
            docs: structuredClone(docs),
            newest: {
              days: newest(names.filter((n) => n.startsWith("days/"))),
              data: newest(names.filter((n) => n.startsWith("data/"))),
            },
          };
        },
      };
    },
  };
  return s;
}

function memory() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() { return data.size; },
  };
}

function device(cloud: ReturnType<typeof server>, start: PlannerState, store = memory()) {
  const d = {
    state: start,
    online: true,
    visible: true,
    store,
    report: null as SyncReport | null,
    usage: createUsage(store, "usage", () => TODAY),
    engine: null as unknown as ReturnType<typeof createSync>,
    boot() {
      d.engine = createSync({
        uid: "u",
        remote: cloud.remote(),
        store,
        usage: d.usage,
        host: {
          get: () => d.state,
          set: (next) => { d.state = next; },
          online: () => d.online,
          visible: () => d.visible,
          report: (r) => { d.report = r; },
        },
      });
      d.engine.start();
    },
    edit(change: (s: PlannerState) => PlannerState) {
      d.state = change(d.state);
      saveUserState(store, "u", d.state);
      d.engine.changed();
    },
    connect(on: boolean) { d.online = on; d.engine.wake(); },
  };
  return d;
}

const settleAll = () => vi.advanceTimersByTimeAsync(PUSH_DELAY * 4);
const retitle = (id: string, title: string) => (s: PlannerState) => ({
  ...s,
  tasks: s.tasks.map((t) => (t.id === id ? { ...t, title } : t)),
});
const title = (s: PlannerState, id: string) => s.tasks.find((t) => t.id === id)?.title;

/** A cloud holding the demo, and two devices that have it. */
async function pair() {
  const cloud = server();
  const a = device(cloud, createInitialState(TODAY));
  saveUserCopy(a.store, "u", a.state, {}, null);
  a.boot();
  await settleAll();
  const b = device(cloud, createEmptyState(TODAY));
  const found = await openAccount(cloud.remote(), b.store, "u", b.state, b.usage);
  if (found.kind !== "cloud") throw new Error("expected data");
  b.state = found.state;
  b.boot();
  await settleAll();
  return { cloud, a, b, setUp: cloud.writes.length };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("two devices", () => {
  it("start equal, and nothing more is written", async () => {
    const { cloud, a, b, setUp } = await pair();
    expect(diffDocs(toDocs(a.state), toDocs(b.state))).toEqual([]);
    expect(cloud.writes).toHaveLength(setUp);
    expect(a.report).toMatchObject({ syncStatus: "saved", pendingCount: 0 });
  });

  it("pass an edit along", async () => {
    const { a, b } = await pair();
    a.edit(retitle("t1", "from a"));
    expect(a.report).toMatchObject({ syncStatus: "saving" });
    await settleAll();
    expect(title(b.state, "t1")).toBe("from a");
  });

  for (const first of ["a", "b"] as const) {
    it(`edit offline and end equal when ${first} returns first`, async () => {
      const { cloud, a, b, setUp } = await pair();
      a.connect(false);
      b.connect(false);
      a.edit(retitle("t1", "a1"));
      a.edit((s) => ({ ...s, tasks: s.tasks.filter((t) => t.id !== "t6") }));
      a.edit((s) => toggleHabit(s, "h2", 5));
      b.edit(retitle("t3", "b3"));
      b.edit((s) => ({ ...s, todayMood: 4 }));
      b.edit((s) => toggleHabit(s, "h3", 5));
      await settleAll();
      expect(a.report).toMatchObject({ syncStatus: "offline" });
      expect(cloud.writes).toHaveLength(setUp);
      const [one, two] = first === "a" ? [a, b] : [b, a];
      one.connect(true);
      await settleAll();
      two.connect(true);
      await settleAll();
      expect(diffDocs(toDocs(a.state), toDocs(b.state))).toEqual([]);
      expect(diffDocs(cloud.docs, toDocs(a.state))).toEqual([]);
      for (const s of [a.state, b.state]) {
        expect([title(s, "t1"), title(s, "t3"), title(s, "t6"), s.todayMood]).toEqual(["a1", "b3", undefined, 4]);
        expect(s.habits.slice(1, 3).map((h) => h.doneToday)).toEqual([true, true]);
      }
    });
  }

  it("finds an edit made just before the tab closed", async () => {
    const { cloud, a } = await pair();
    a.edit(retitle("t1", "typed then closed"));
    a.engine.stop(); // before the delay ran out
    const again = device(cloud, readUserCopy(a.store, "u", TODAY)!, a.store);
    again.boot();
    await settleAll();
    expect(cloud.docs["data/tasks"]).toBeDefined();
    expect(diffDocs(cloud.docs, toDocs(again.state))).toEqual([]);
    expect(title(again.state, "t1")).toBe("typed then closed");
  });

  it("sends what is waiting as soon as the page is hidden", async () => {
    const { cloud, a, setUp } = await pair();
    a.edit(retitle("t1", "quick"));
    a.visible = false;
    a.engine.wake();
    await vi.advanceTimersByTimeAsync(0);
    expect(cloud.writes).toHaveLength(setUp + 1);
  });

  it("survives a crash between the push and saving what it agreed", async () => {
    const { cloud, a, b } = await pair();
    a.edit(retitle("t1", "pushed"));
    const key = userKey("u");
    let beforeAnswer = "";
    cloud.quiet = true;
    const setItem = a.store.setItem;
    a.store.setItem = (k, v) => {
      // only the note made before sending reaches storage
      if (k === key && !beforeAnswer && Object.keys(JSON.parse(v).inFlight).length) beforeAnswer = v;
      setItem(k, v);
    };
    await settleAll();
    cloud.quiet = false;
    a.engine.stop();
    cloud.announce(Object.keys(cloud.docs)); // the other device does hear of it
    setItem(key, beforeAnswer);
    const again = device(cloud, readUserCopy(a.store, "u", TODAY)!, a.store);
    again.boot();
    await settleAll();
    expect(title(again.state, "t1")).toBe("pushed");
    expect(diffDocs(cloud.docs, toDocs(b.state))).toEqual([]);
    expect(diffDocs(cloud.docs, toDocs(again.state))).toEqual([]);
  });

  it("is not starved by something that changes every second", async () => {
    const { cloud, a, setUp } = await pair();
    a.edit(retitle("t1", "during focus"));
    for (let i = 1; i <= 6; i += 1) {
      a.edit((s) => ({ ...s, focusTimer: { ...s.focusTimer, secondsLeft: 1000 - i } }));
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(cloud.writes).toHaveLength(setUp + 1);
  });
});

describe("limits and errors", () => {
  it("pauses above the daily limit and keeps the edit", async () => {
    const { cloud, a, setUp } = await pair();
    a.usage.add(DAILY_LIMIT, 1);
    a.edit(retitle("t1", "later"));
    await settleAll();
    expect(a.report).toMatchObject({ syncStatus: "paused" });
    expect(a.report?.syncMessage).toMatch(/until tomorrow/);
    expect(cloud.writes).toHaveLength(setUp);
    expect(a.report?.pendingCount).toBeGreaterThan(0);
  });

  it("starts a new count the next day", () => {
    const store = memory();
    let day = TODAY;
    const usage = createUsage(store, "usage", () => day);
    usage.add(DAILY_LIMIT + 1, 0);
    expect(usage.exceeded()).toBe(true);
    day = "2026-12-27";
    expect(usage.exceeded()).toBe(false);
  });

  it("stops on a refusal, says so, and tries again later", async () => {
    const { cloud, a } = await pair();
    cloud.error = { code: "resource-exhausted" };
    a.edit(retitle("t1", "kept"));
    await settleAll();
    expect(a.report).toMatchObject({ syncStatus: "error" });
    expect(a.report?.pendingCount).toBeGreaterThan(0);
    cloud.error = null;
    await vi.advanceTimersByTimeAsync(61_000 + PUSH_DELAY * 2);
    expect(a.report).toMatchObject({ syncStatus: "saved", pendingCount: 0 });
  });
});

describe("signing in and out", () => {
  it("asks only when the cloud is empty, uploading nothing before the choice", async () => {
    const cloud = server();
    const store = memory();
    expect(await openAccount(cloud.remote(), store, "u", createInitialState(TODAY), createUsage(memory(), "usage", () => TODAY))).toEqual({ kind: "empty" });
    expect(cloud.writes).toHaveLength(0);
    expect(store.length).toBe(0);
  });

  for (const choice of ["bring", "fresh"] as const) {
    it(`first sign-in: ${choice}`, async () => {
      const cloud = server();
      const guest = { ...createInitialState(TODAY), theme: "dark" as const, xp: 77 };
      const d = device(cloud, firstPlanner(choice, guest));
      saveUserCopy(d.store, "u", d.state, {}, null);
      d.boot();
      await settleAll();
      expect(diffDocs(cloud.docs, toDocs(d.state))).toEqual([]);
      expect(d.state.theme).toBe("dark");
      expect(d.state.xp).toBe(choice === "bring" ? 77 : 0);
      expect(d.state.tasks.length > 0).toBe(choice === "bring");
    });
  }

  it("flush reports what could not be saved, then saves it once online", async () => {
    const { a } = await pair();
    a.connect(false);
    a.edit(retitle("t1", "offline"));
    expect(await a.engine.flush()).toMatchObject({ ok: false });
    a.online = true;
    expect(await a.engine.flush()).toEqual({ ok: true, pending: 0 });
  });

  it("removes only that user's copy", () => {
    const store = memory();
    saveState(store, createInitialState(TODAY));
    saveUserCopy(store, "u", createInitialState(TODAY), {}, null);
    saveUserCopy(store, "u2", createInitialState(TODAY), {}, null);
    removeUserData(store, "u");
    expect([...store.data.keys()].filter((k) => k.includes(":u")).every((k) => k.includes(":u2"))).toBe(true);
    expect(store.getItem("dayfold_planner_v3")).not.toBeNull();
    expect(store.getItem(userKey("u"))).toBeNull();
  });
});

describe("export and import", () => {
  const mine = () => ({ ...createInitialState(TODAY), xp: 12 });

  it("gives back what was exported, keeping a copy of what it replaces", () => {
    vi.setSystemTime(new Date(2026, 11, 26, 9));
    const store = memory();
    const result = importPlanner(exportPlanner(mine()), store, { ...mine(), xp: 500 }, null);
    expect(result.ok && result.state.xp).toBe(12);
    expect(JSON.parse(store.getItem(BEFORE_RESET_KEY)!).xp).toBe(500);
  });

  it("keeps a signed-in user's backup with their data", () => {
    const store = memory();
    importPlanner(exportPlanner(mine()), store, { ...mine(), xp: 500 }, "u");
    expect([...store.data.keys()]).toEqual([`${userKey("u")}:before_reset`]);
  });

  it("refuses other files, newer versions and damaged data without changing anything", () => {
    const store = memory();
    for (const text of ["nope", "{}", "[]", "null",
      JSON.stringify({ ...mine(), schemaVersion: 4 }), JSON.stringify({ ...mine(), tasks: "gone" })]) {
      expect(importPlanner(text, store, mine(), null).ok).toBe(false);
    }
    expect(store.length).toBe(0);
  });
});

describe("a server copy arriving while a write is still on its way", () => {
  /**
   * The server takes the write, `during` runs before write() resolves. As with
   * Firestore, the sender hears nothing of the document until then or later.
   */
  async function slowWrite() {
    const cloud = server();
    let during: ((names: string[]) => Promise<void> | void) | null = null;
    const d = device(cloud, createInitialState(TODAY));
    const plain = cloud.remote.bind(cloud);
    cloud.remote = () => {
      const remote = plain();
      return {
        ...remote,
        async transact(names, build) {
          const run = during;
          during = null;
          if (!run) return remote.transact(names, build);
          cloud.quiet = true;
          await remote.transact(names, build);
          cloud.quiet = false;
          await run(names);
        },
      };
    };
    saveUserCopy(d.store, "u", d.state, {}, null);
    d.boot();
    await settleAll();
    return { cloud, d, next: (f: (names: string[]) => Promise<void> | void) => void (during = f) };
  }

  const expectAgreed = (cloud: ReturnType<typeof server>, d: ReturnType<typeof device>) => {
    expect(diffDocs(cloud.docs, toDocs(d.state))).toEqual([]);
    expect(d.report).toMatchObject({ syncStatus: "saved", pendingCount: 0 });
  };

  it("another device's later write to the same field wins here too", async () => {
    const { cloud, d, next } = await slowWrite();
    next(async () => {
      const theirs = toDocs(retitle("t1", "theirs, later")(d.state));
      await cloud.other(diffDocs(cloud.docs, theirs));
    });
    d.edit(retitle("t1", "mine"));
    await settleAll();
    expect(title(d.state, "t1")).toBe("theirs, later");
    expectAgreed(cloud, d);
  });

  it("an edit undone while it was being sent stays undone", async () => {
    const { cloud, d, next } = await slowWrite();
    const original = title(d.state, "t1")!;
    next((names) => {
      d.edit(retitle("t1", original));
      cloud.announce(names); // the echo of "changed", after the undo
    });
    d.edit(retitle("t1", "changed"));
    await settleAll();
    expect(title(d.state, "t1")).toBe(original);
    expectAgreed(cloud, d);
  });

  it("keeps an edit whose write fails after another device's copy arrived", async () => {
    const { cloud, d, next } = await slowWrite();
    next(async () => {
      await cloud.other(diffDocs(cloud.docs, toDocs(retitle("t3", "theirs")(d.state))));
      throw { code: "unavailable" };
    });
    d.edit(retitle("t1", "mine"));
    await settleAll();
    expect([title(d.state, "t1"), title(d.state, "t3")]).toEqual(["mine", "theirs"]);
    expectAgreed(cloud, d);
  });
});

describe("opening an account", () => {
  it("counts its reads, at least one for each empty folder", async () => {
    const cloud = server();
    const store = memory();
    const usage = createUsage(store, "usage", () => TODAY);
    await openAccount(cloud.remote(), store, "u", createInitialState(TODAY), usage);
    expect(usage.get().reads).toBe(2);
    await cloud.other(diffDocs({}, toDocs(createInitialState(TODAY))));
    await openAccount(cloud.remote(), store, "u", createEmptyState(TODAY), usage);
    expect(usage.get().reads).toBe(2 + Object.keys(cloud.docs).length);
  });
});

describe("Firestore shapes", () => {
  /** Paths of any array sitting directly inside another, which Firestore refuses. */
  function nested(value: unknown, path = "", inArray = false): string[] {
    if (Array.isArray(value)) {
      return [...(inArray ? [path] : []), ...value.flatMap((v, i) => nested(v, `${path}[${i}]`, true))];
    }
    if (value && typeof value === "object") {
      return Object.entries(value).flatMap(([k, v]) => nested(v, `${path}.${k}`));
    }
    return [];
  }

  /** Every optional field of every item filled. */
  function full(): PlannerState {
    const s = createInitialState(TODAY);
    const ticks = [{ id: "c1", text: "x", done: true }];
    const run = { n: 3, on: TODAY };
    return {
      ...s,
      sleepSetOn: TODAY,
      gratitudeRun: run,
      gratitude: ["a", "b", "c"],
      todayMood: 3,
      waterLastTime: "09:00",
      blocks: s.blocks.map((b) => ({
        ...b, done: true, subtasksDone: 1, subtasksTotal: 2, location: "l", notes: "n", checklist: ticks,
      })),
      tasks: s.tasks.map((t) => ({ ...t, subtasks: ticks, note: "n", date: TODAY })),
      laterTasks: s.tasks.map((t) => ({ ...t, id: `later-${t.id}`, date: "2027-01-05", subtasks: ticks })),
      habits: s.habits.map((h) => ({ ...h, isNew: true, run })),
      expenses: s.expenses.map((e) => ({ ...e, refId: "r" })),
      calendarEvents: s.calendarEvents.map((e) => ({ ...e, time: "10:00", done: true, weekly: true, billId: "b" })),
      exercises: s.exercises.map((e) => ({ ...e, sets: e.sets.map(() => true) })),
      bills: s.bills.map((b) => ({ ...b, isSub: true, paidMonth: "2026-12", since: TODAY })),
      books: s.books.map((b) => ({ ...b, cover: "c", year: 2026, rating: 5, notes: "n" })),
      birthdays: s.birthdays.map((b) => ({ ...b, gifts: [{ id: "g", text: "t", done: true, doneFor: 2026 }] })),
      goalExtras: { g1: { target: TODAY, notes: "n", order: ["m1", "m2"], habitIds: ["h1"] } },
      weekPlan: { [TODAY]: [{ id: "w1", t: "x", c: "#000" }] },
      packed: { p1: true },
      plannedMeals: ["a"],
      unscheduled: ["x"],
      weeklyReviews: { "2026-12-21": { highlight: "h", nextFocus: "f" } },
    };
  }

  for (const [name, make] of Object.entries({
    seed: () => createInitialState(TODAY),
    rolled: () => rollTo(full(), "2027-01-07"),
    full,
  })) {
    it(`${name}: no array inside an array, in documents or in writes`, () => {
      const docs = toDocs(make());
      expect(nested(docs)).toEqual([]);
      const writes = diffDocs({}, docs).flatMap((d) => d.changes.map((c) => c.value));
      expect(writes.flatMap((v) => nested(v))).toEqual([]);
    });
  }

  it("the check itself notices one", () => {
    expect(nested({ a: { b: [[1]] } })).toHaveLength(1);
  });
});
