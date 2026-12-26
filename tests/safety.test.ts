/* One test for each way the sync review found to lose, revert or repeat data. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { diffDocs } from "../src/lib/cloud/merge";
import { toDocs } from "../src/lib/cloud/shape";
import { plannerFrom, PUSH_DELAY, userKey } from "../src/lib/cloud/sync";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";
import { addTask, createCloud, holding, star, task, tick, type Client } from "./helpers/cloud";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());
const advance = () => vi.advanceTimersByTimeAsync(PUSH_DELAY + 10);

const DAY = "2027-03-10";
const NEXT = "2027-03-11";

async function two(over: Partial<PlannerState> = {}) {
  const cloud = createCloud(over, DAY);
  const a = cloud.device(advance);
  const b = cloud.device(advance);
  await a.pull();
  await b.pull();
  return { ...cloud, a, b };
}
const ids = (c: Client) => c.state.tasks.map((t) => t.id);
const open = (c: Client) => c.state.tasks.filter((t) => !t.done).map((t) => t.id);
const goal = (milestones: { id: string; text: string; done: boolean }[] = []) => [
  { id: "g", shortTitle: "g", title: "g", tagline: "t", tone: "blue" as const, milestones },
];
const addMilestone = (id: string) => (s: PlannerState) => ({
  ...s,
  goals: goal([...s.goals[0].milestones, { id, text: id, done: false }]),
});
const milestones = (c: Client) => c.state.goals[0].milestones.map((m) => m.id).sort();

describe("Must 2: two open devices settle", () => {
  it("stops writing after ticks made in different orders", async () => {
    const { server, a, b } = await two();
    b.edit(addTask("t1"));
    await b.sync();
    a.edit(addTask("t2"));
    a.edit(tick("t2"));
    b.edit(tick("t1"));
    for (let i = 0; i < 3; i++) {
      await a.sync();
      await b.sync();
    }
    const before = server.written.length;
    for (let i = 0; i < 20; i++) for (const c of [a, b]) await c.sync();
    expect(server.written.length).toBe(before);
    expect(ids(a)).toEqual(ids(b));
  });

  it("builds the same documents from them whatever order this device had", () => {
    let seed = 7;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const shuffle = <T,>(list: T[]) => {
      const out = [...list];
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    };
    const full = createInitialState(DAY);
    for (let round = 0; round < 80; round++) {
      const tasks = shuffle(full.tasks).map((t) => ({ ...t, done: random() < 0.4 }));
      const source: PlannerState = {
        ...full,
        tasks,
        laterTasks: [task("later", { date: "2027-04-01" })],
        journalEntries: shuffle(full.journalEntries),
        calendarEvents: shuffle(full.calendarEvents),
        goals: shuffle(full.goals),
      };
      const docs = toDocs(source);
      const local: PlannerState = {
        ...(random() < 0.5 ? source : createEmptyState(DAY)),
        tasks: shuffle([...tasks, task(`extra${round}`)]).map((t) => ({ ...t, done: random() < 0.5 })),
      };
      expect(diffDocs(docs, toDocs(plannerFrom(docs, local)!))).toEqual([]);
    }
  });

  it("gives up on a document it keeps having to send again, and says so", async () => {
    const { server, a } = await two({ tasks: [task("t")] });
    a.edit(tick("t"));
    await a.sync();
    const before = server.attempts.length;
    for (let i = 1; i <= 20; i++) {
      // a broken client keeps putting the finished task back among the open ones
      server.apply([
        { doc: "data/tasks", changes: [
          { path: ["tasks", "items", "t"], value: { ...task("t"), note: `${i}` } },
          { path: ["tasks", "order"], value: ["t"] },
        ] },
      ]);
      await a.sync();
    }
    expect(server.attempts.length - before).toBeLessThanOrEqual(5);
    expect(a.report).toMatchObject({ syncStatus: "error" });
    expect(a.report?.syncMessage).toMatch(/tasks/i);
  });
});

describe("Should 1: the planner and what was agreed are saved together", () => {
  it("a full disk does not delete another device's task", async () => {
    const { server, a, b } = await two();
    a.store.full = (key) => key === userKey("u");
    b.edit(addTask("fromB"));
    await b.sync();
    await a.pull();
    a.edit((s) => ({ ...s, waterGlasses: 2 }));
    await a.push();
    await a.ack();
    a.engine.stop();
    a.store.full = null;
    a.boot();
    await a.sync();
    await b.sync();
    expect(holding(server, "fromB")).toEqual(["data/tasks"]);
    expect(open(b)).toEqual(["fromB"]);
  });

  it("says so when the copy cannot be saved, and sends nothing", async () => {
    const { server, a } = await two();
    a.store.full = () => true;
    const before = server.written.length;
    a.edit((s) => ({ ...s, waterGlasses: 2 }));
    await a.push();
    await a.ack();
    expect(server.written.length).toBe(before);
    expect(a.report).toMatchObject({ syncStatus: "error" });
    expect(a.report?.syncMessage).toMatch(/storage/i);
  });

  it("a crash part way through taking a change does not revert a later one", async () => {
    const { server, a, b } = await two();
    b.edit((s) => ({ ...s, dailyBudget: 111 }));
    await b.sync();
    a.store.crashIn = 1;
    await a.pull();
    expect(a.store.dead).toBe(true);
    a.engine.stop();
    b.edit((s) => ({ ...s, dailyBudget: 222 }));
    await b.sync();
    a.boot();
    await a.sync();
    await a.sync();
    await b.sync();
    expect(server.docs["data/money"].budget).toBe(222);
    expect(b.state.dailyBudget).toBe(222);
  });
});

describe("Should 2: a finished task stays finished", () => {
  it("when it was edited offline elsewhere and midnight has passed", async () => {
    const { server, a, b } = await two({ tasks: [task("t")] });
    b.connect(false);
    b.edit(star("t"));
    a.edit(tick("t"));
    await a.sync();
    b.roll(NEXT);
    b.connect(true);
    await b.sync();
    await b.sync();
    a.roll(NEXT);
    await a.sync();
    await b.sync();
    expect(holding(server, "t")).toEqual([`days/${DAY}`]);
    expect(open(a)).toEqual([]);
    expect(open(b)).toEqual([]);
    expect(a.state.days[DAY].tasks).toMatchObject([{ id: "t", done: true, starred: true }]);
  });

  it("counts once when two devices ticked it on different days", async () => {
    const { server, a, b } = await two({ tasks: [task("t")] });
    b.connect(false);
    a.edit(tick("t"));
    await a.sync();
    b.roll(NEXT);
    b.edit(tick("t"));
    b.connect(true);
    await b.sync();
    await b.sync();
    a.roll(NEXT);
    await a.sync();
    await b.sync();
    expect(holding(server, "t")).toEqual([`days/${DAY}`]);
  });
});

describe("Should 4: two changes inside one item both survive", () => {
  it("two milestones added to one goal before either device heard of the other", async () => {
    const { server, a, b } = await two({ goals: goal() });
    a.edit(addMilestone("fromA"));
    b.edit(addMilestone("fromB"));
    await a.push();
    await b.push();
    await a.ack();
    await b.ack();
    await a.sync();
    await b.sync();
    await a.sync();
    expect(milestones(a)).toEqual(["fromA", "fromB"]);
    expect(milestones(b)).toEqual(["fromA", "fromB"]);
    expect(diffDocs(server.docs, toDocs(a.state))).toEqual([]);
  });

  it("a write that reaches the server hours later", async () => {
    const { a, b } = await two({ goals: goal() });
    a.edit(addMilestone("fromA"));
    await a.push(); // on its way, then A loses the network
    a.connect(false);
    b.edit(addMilestone("fromB"));
    await b.sync();
    a.connect(true);
    await a.ack();
    await a.sync();
    await b.sync();
    expect(milestones(a)).toEqual(["fromA", "fromB"]);
    expect(milestones(b)).toEqual(["fromA", "fromB"]);
  });
});

describe("something heard while a write was on its way", () => {
  for (const answer of ["first the answer", "first the echo"]) {
    it(`stays deleted when deleted before the write finished (${answer})`, async () => {
      const { a, b } = await two({ goals: goal() });
      a.edit(addMilestone("mine"));
      await a.push(); // the transaction is waiting
      b.edit(addMilestone("theirs"));
      await b.sync();
      await a.pull();
      a.edit((s) => ({ ...s, goals: goal(s.goals[0].milestones.filter((m) => m.id !== "theirs")) }));
      if (answer === "first the echo") {
        a.serverGets();
        await a.pull();
      }
      await a.ack();
      await a.sync();
      await b.sync();
      expect(milestones(a)).toEqual(["mine"]);
      expect(milestones(b)).toEqual(["mine"]);
    });
  }
});

describe("Should 5: nothing is skipped", () => {
  it("app hidden after one of the two queries answered", async () => {
    const { server, a, b } = await two();
    await a.hide();
    b.edit(addTask("fromB"));
    await b.sync();
    server.clock += 10 * 60_000;
    b.edit((s) => ({ ...s, waterGlasses: 3 }));
    await b.sync();
    a.show();
    await a.snap("days");
    await a.hide();
    a.show();
    await a.sync();
    expect(ids(a)).toEqual(["fromB"]);
  });
});

describe("Should 6: a refused write", () => {
  const refuseMoney = (names: string[]) =>
    names.includes("data/money") ? { code: "permission-denied" } : null;

  it("does not hold up the others, is named, and is not repeated", async () => {
    const { server, a, b } = await two();
    server.reject = refuseMoney;
    a.edit((s) => ({ ...s, dailyBudget: 7, waterGlasses: 4 }));
    await a.push();
    await a.ack();
    await b.pull();
    expect(b.state.waterGlasses).toBe(4);
    expect(a.report).toMatchObject({ syncStatus: "error", pendingCount: 1 });
    expect(a.report?.syncMessage).toMatch(/money/i);
    for (let i = 0; i < 30; i++) {
      await vi.advanceTimersByTimeAsync(60_000);
      await a.pull();
      await a.ack();
    }
    expect(server.attempts.filter((n) => n.includes("data/money"))).toHaveLength(1);
    // another edit elsewhere still goes, and the refused one stays on the device
    a.edit((s) => ({ ...s, steps: 100 }));
    await a.push();
    await a.ack();
    await b.pull();
    expect(b.state.steps).toBe(100);
    expect(a.state.dailyBudget).toBe(7);
    // changing it tries again
    server.reject = null;
    a.edit((s) => ({ ...s, dailyBudget: 8 }));
    await a.push();
    await a.ack();
    expect(server.docs["data/money"].budget).toBe(8);
    expect(a.report).toMatchObject({ syncStatus: "saved", pendingCount: 0 });
  });

  it("waits longer each time the server is unreachable, until a write succeeds", async () => {
    const { server, a } = await two();
    server.reject = () => ({ code: "resource-exhausted" });
    a.edit((s) => ({ ...s, waterGlasses: 1 }));
    const times: number[] = [];
    for (let s = 0; s < 1200; s++) {
      await vi.advanceTimersByTimeAsync(1000);
      await a.pull();
      const before = server.attempts.length;
      await a.ack();
      if (server.attempts.length > before) times.push(s);
    }
    const gaps = times.slice(1).map((t, i) => t - times[i]);
    expect(gaps.length).toBeGreaterThan(1);
    expect(gaps.at(-1)!).toBeGreaterThan(gaps[0] * 3);
  });
});

describe("Should 7: a write the app never heard back about", () => {
  /** A sends; the server takes the write to `lost`, and A closes before hearing. */
  async function closedBeforeTheAnswer(lost: string, change: (s: PlannerState) => PlannerState) {
    const cloud = await two({ goals: goal() });
    const { a } = cloud;
    a.edit(change);
    await a.push();
    expect(a.ops[0].names).toContain(lost);
    a.serverGets();
    a.engine.stop();
    return cloud;
  }
  async function reopenNextDay({ a, b }: { a: Client; b: Client }) {
    a.today = NEXT;
    b.roll(NEXT);
    a.boot();
    await a.sync();
    await a.sync();
    await b.sync();
  }

  it("does not bring back what another device then deleted", async () => {
    const cloud = await closedBeforeTheAnswer("data/plans", addMilestone("m1"));
    const { a, b } = cloud;
    await b.sync();
    b.edit((s) => ({ ...s, goals: goal() }));
    await b.sync();
    await reopenNextDay(cloud);
    expect(milestones(a)).toEqual([]);
    expect(milestones(b)).toEqual([]);
  });

  it("does not reopen what another device then finished", async () => {
    const cloud = await closedBeforeTheAnswer("data/tasks", addTask("t"));
    const { server, b } = cloud;
    await b.sync();
    b.edit(tick("t"));
    await b.sync();
    await reopenNextDay(cloud);
    expect(holding(server, "t")).toEqual([`days/${DAY}`]);
    expect(open(b)).toEqual([]);
  });
});

describe("R4 Must 1: hearing an earlier write keeps the record of a later one", () => {
  const step = (text: string) => [{ id: "s1", text, done: false }];
  const cases: [string, Partial<PlannerState>, (s: PlannerState) => PlannerState, (s: PlannerState) => PlannerState, (s: PlannerState) => PlannerState, (s: PlannerState) => unknown, unknown][] = [
    ["a deleted goal step stays deleted", { goals: goal() },
      addMilestone("first"), addMilestone("second"),
      (s) => ({ ...s, goals: goal(s.goals[0].milestones.filter((m) => m.id !== "second")) }),
      (s) => s.goals[0].milestones.map((m) => m.id), ["first"]],
    ["a later rename of a step stands", { goals: goal(step("old")) },
      (s) => ({ ...s, goals: goal([{ id: "s1", text: "old", done: true }]) }),
      (s) => ({ ...s, goals: goal([{ id: "s1", text: "from A", done: true }]) }),
      (s) => ({ ...s, goals: goal([{ id: "s1", text: "from B", done: true }]) }),
      (s) => s.goals[0].milestones[0].text, "from B"],
    ["a later budget stands", {},
      (s) => ({ ...s, dailyBudget: 150 }), (s) => ({ ...s, dailyBudget: 200 }), (s) => ({ ...s, dailyBudget: 300 }),
      (s) => s.dailyBudget, 300],
  ];
  /* A saves, the answer is lost; A saves again and hears the first while that is
     on its way; it lands and the app closes; B changes the same thing */
  it.each(cases)("%s", async (_, over, first, second, theirs, read, expected) => {
    const { a, b } = await two(over);
    a.edit(first);
    await a.push();
    a.serverGets();
    a.ops.shift()!.answer({ code: "unavailable" });
    await vi.advanceTimersByTimeAsync(1);
    a.edit(second);
    for (let i = 0; i < 20 && !a.ops.length; i++) await vi.advanceTimersByTimeAsync(60_000);
    expect(a.ops.length).toBe(1);
    await a.pull();
    a.serverGets();
    a.ops.length = 0;
    a.engine.stop();
    await b.pull();
    b.edit(theirs);
    await b.sync();
    a.boot();
    for (let i = 0; i < 3; i++) {
      await a.sync();
      await b.sync();
    }
    expect(read(a.state)).toEqual(expected);
    expect(read(b.state)).toEqual(expected);
  });

  it("several saves that never reach the server do not push out the one that did", async () => {
    const { a, b } = await two();
    a.edit((s) => ({ ...s, dailyBudget: 200 }));
    await a.push();
    a.serverGets();
    a.ops.shift()!.answer({ code: "unavailable" });
    await vi.advanceTimersByTimeAsync(1);
    for (let n = 0; n < 4; n++) {
      a.edit((s) => ({ ...s, steps: n + 1 }));
      for (let i = 0; i < 20 && !a.ops.length; i++) await vi.advanceTimersByTimeAsync(60_000);
      a.ops.shift()?.answer({ code: "unavailable" });
      await vi.advanceTimersByTimeAsync(1);
    }
    a.engine.stop();
    await b.pull();
    b.edit((s) => ({ ...s, dailyBudget: 300 }));
    await b.sync();
    a.boot();
    for (let i = 0; i < 3; i++) await a.sync();
    expect(a.state.dailyBudget).toBe(300);
  });
});

describe("unticked before the tick was answered", () => {
  it("takes the finished copy out of its day, so no device can then remove both", async () => {
    const { server, a, b } = await two();
    a.edit(addTask("t1"));
    await a.sync();
    a.edit(star("t1"));
    a.edit(tick("t1"));
    await a.push();
    a.serverGets();
    a.ops.shift()!.answer({ code: "unavailable" });
    await vi.advanceTimersByTimeAsync(1);
    a.edit((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === "t1" ? { ...t, done: false } : t)) }));
    for (let i = 0; i < 20 && !a.ops.length; i++) await vi.advanceTimersByTimeAsync(60_000);
    await a.ack();
    // Another device now looks, before this one hears anything
    expect(holding(server, "t1")).toEqual(["data/tasks"]);
    for (let i = 0; i < 3; i++) {
      await b.sync();
      await a.sync();
    }
    expect([ids(a), ids(b), open(a)]).toEqual([["t1"], ["t1"], ["t1"]]);
  });
});
