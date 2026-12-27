/* Morning review, cloud sync: one test for each way two devices could lose something. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { creditFocus, gainXp, saveGratitudeFor, toggleHabit } from "../src/lib/day";
import { diffDocs } from "../src/lib/cloud/merge";
import { toDocs } from "../src/lib/cloud/shape";
import { createSync, firstPlanner, openAccount, PUSH_DELAY, saveUserCopy, type SyncReport } from "../src/lib/cloud/sync";
import { createEmptyState } from "../src/lib/seed";
import { createUsage, DAILY_LIMIT } from "../src/lib/cloud/usage";
import type { PlannerState } from "../src/lib/types";
import { addTask, createClient, createCloud, createServer, holding, memory, micro, task, tick } from "./helpers/cloud";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());
const advance = () => vi.advanceTimersByTimeAsync(PUSH_DELAY + 10);

const DAY = "2027-03-10";

/** Two devices with the same planner, neither of which has pulled. */
function pair(over: Partial<PlannerState> = {}) {
  const cloud = createCloud(over, DAY);
  return { ...cloud, a: cloud.device(advance), b: cloud.device(advance) };
}

describe("running totals changed on both devices", () => {
  const jar = { id: "j", name: "Goa", emoji: "x", saved: 1000, target: 5000, tone: "blue" };
  const start = {
    waterGlasses: 2, steps: 1000, focusSessionsDone: 1, focusMinutesToday: 25, focusSessionsTotal: 6,
    gardenFlowers: [0, 0, 1, 0, 0, 0, 0], level: 3, xp: 95, spanishXp: 100,
    savingsJars: [jar] as unknown as PlannerState["savingsJars"],
    family: [{ id: "m", name: "Me", role: "Owner", avatar: "", tone: "coral", helpedCount: 5 }] as PlannerState["family"],
  };
  const tap = (glasses: number, rupees: number, xp: number, more: number) => (s: PlannerState) =>
    gainXp({
      ...s,
      waterGlasses: Math.min(12, s.waterGlasses + glasses),
      savingsJars: s.savingsJars.map((j) => ({ ...j, saved: Math.min(j.target, j.saved + rupees) })),
      steps: s.steps + more * 1000,
      spanishXp: s.spanishXp + more * 10,
      family: s.family.map((m) => ({ ...m, helpedCount: m.helpedCount + more })),
    }, xp);
  const totals = (s: PlannerState) => ({
    water: s.waterGlasses, jar: s.savingsJars[0].saved, level: s.level, xp: s.xp, steps: s.steps,
    spanish: s.spanishXp, helped: s.family[0].helpedCount,
  });

  for (const closed of [true, false]) {
    it(`are added up when the phone was ${closed ? "closed before the first answer" : "open"}`, async () => {
      const { a: phone, b: laptop } = pair(start);
      phone.edit(tap(1, 200, 4, 1));
      if (closed) {
        await phone.hide();
        phone.engine.stop();
      }
      await laptop.pull();
      laptop.edit(tap(5, 500, 20, 2));
      await laptop.sync();
      if (closed) phone.visible = true;
      if (closed) phone.boot();
      await phone.sync();
      await laptop.sync();
      const right = { water: 8, jar: 1700, level: 4, xp: 19, steps: 4000, spanish: 130, helped: 8 };
      expect(totals(phone.state)).toEqual(right);
      expect(totals(laptop.state)).toEqual(right);
    });
  }

  it("count two equal additions twice, on a day neither had used", async () => {
    const { a, b } = pair();
    const glass = (s: PlannerState) => ({ ...s, waterGlasses: s.waterGlasses + 1 });
    a.edit(glass);
    b.edit(glass);
    await a.sync();
    await b.sync();
    await a.sync();
    expect([a.state.waterGlasses, b.state.waterGlasses]).toEqual([2, 2]);
  });

  it("add up focus time, and stay inside the limits the app has", async () => {
    const { server, a, b } = pair({ ...start, waterGlasses: 10, focusSessionsDone: 5, savingsJars: [{ ...jar, saved: 4900 }] as never });
    a.edit((s) => creditFocus(tap(2, 100, 0, 0)(s), 25));
    b.edit((s) => creditFocus(tap(2, 100, 0, 0)(s), 25));
    for (let i = 0; i < 2; i++) for (const c of [a, b]) await c.sync();
    for (const { state } of [a, b]) {
      expect([state.focusMinutesToday, state.focusSessionsDone, state.gardenFlowers[2]]).toEqual([75, 6, 3]);
      expect([state.waterGlasses, state.savingsJars[0].saved]).toEqual([12, 5000]);
    }
    const written = server.written.length;
    for (let i = 0; i < 3; i++) for (const c of [a, b]) await c.sync();
    expect(server.written.length).toBe(written);
  });
});

describe("gratitude written on both devices", () => {
  const write = (...lines: string[]) => (s: PlannerState) => saveGratitudeFor(s, lines);

  it("keeps the lines of both", async () => {
    const { a: phone, b: laptop } = pair();
    laptop.edit(write("laptop one", "laptop two", ""));
    await laptop.sync();
    phone.edit(write("", "", "phone three"));
    await phone.sync();
    await laptop.sync();
    for (const { state } of [phone, laptop]) {
      expect(state.gratitude).toEqual(["laptop one", "laptop two", "phone three"]);
    }
  });

  it("keeps a line added while the others were being cleared, and takes the clearing", async () => {
    const { a, b } = pair({ gratitude: ["old", "", ""] });
    a.edit((s) => ({ ...s, gratitude: ["", "", ""] }));
    b.edit(write("old", "new", ""));
    for (let i = 0; i < 2; i++) for (const c of [a, b]) await c.sync();
    for (const { state } of [a, b]) expect(state.gratitude).toEqual(["", "new", ""]);
  });
});

describe("streaks", () => {
  const MON = "2027-03-08";
  const TUE = "2027-03-09";
  const habit = {
    id: "h", name: "Walk", icon: "walk", days: [true, false, false, false, false, false, false],
    streak: 12, doneToday: true, run: { n: 12, on: MON },
  };
  const tickHabit = (weekday: number) => (s: PlannerState) => toggleHabit(s, "h", weekday);
  const write = (s: PlannerState) => saveGratitudeFor(s, ["tea", "", ""]);

  /** Both devices have a run of 12 that ends on Monday. */
  function onMonday() {
    const over = {
      habits: [habit] as unknown as PlannerState["habits"],
      gratitude: ["sun", "", ""], gratitudeStreak: 12, gratitudeRun: { n: 12, on: MON },
    };
    const cloud = createCloud(over, MON);
    return { ...cloud, phone: cloud.device(advance), laptop: cloud.device(advance) };
  }
  const streaks = ({ state }: { state: PlannerState }) => [state.habits[0].streak, state.gratitudeStreak];

  for (const first of ["phone", "laptop"] as const) {
    it(`goes on when a device was a day behind, and the ${first} syncs first`, async () => {
      const { phone, laptop } = onMonday();
      laptop.roll(TUE);
      laptop.edit(tickHabit(1));
      laptop.edit(write);
      phone.roll(DAY);
      phone.edit(tickHabit(2)); // Tuesday's tick has not arrived yet
      phone.edit(write);
      const order = first === "phone" ? [phone, laptop] : [laptop, phone];
      for (const c of [...order, ...order]) await c.sync();
      laptop.roll(DAY);
      expect(phone.state.habits[0].days.slice(0, 3)).toEqual([true, true, true]);
      for (const c of [phone, laptop]) expect(streaks(c)).toEqual([14, 14]);
    });
  }

  it("goes on when the device was behind for more than a day", async () => {
    const { phone, laptop } = onMonday();
    laptop.roll(TUE);
    laptop.edit(tickHabit(1));
    await laptop.sync();
    phone.connect(false);
    for (const [i, day] of [DAY, "2027-03-11"].entries()) {
      phone.roll(day);
      phone.edit(tickHabit(2 + i));
    }
    phone.connect(true);
    await phone.sync();
    expect(streaks(phone)[0]).toBe(15);
  });

  it("starts again after a day missed on both", async () => {
    const { phone, laptop } = onMonday();
    laptop.roll(TUE);
    laptop.edit(tickHabit(1));
    await laptop.sync();
    phone.roll("2027-03-11"); // nothing on Wednesday
    phone.edit(tickHabit(3));
    await phone.sync();
    expect(streaks(phone)[0]).toBe(1);
  });
});

describe("a second device set up during the first upload", () => {
  const brought: PlannerState = {
    ...createEmptyState(DAY), tasks: [task("t")], waterGlasses: 1,
    level: 9, xp: 77, spanishXp: 555, spanishStreak: 21, dailyBudget: 4321, waterGoal: 11,
  };
  const values = ({ state: s }: { state: PlannerState }) =>
    [s.level, s.xp, s.spanishXp, s.spanishStreak, s.dailyBudget, s.waterGoal, s.waterGlasses, s.tasks.length];
  const right = values({ state: brought });

  /** The laptop brings its planner; only its first documents are online yet. */
  async function uploading() {
    const server = createServer();
    const store = memory();
    saveUserCopy(store, "u", brought, {}, null);
    const laptop = createClient(server, brought, store, advance);
    laptop.boot();
    await laptop.pull();
    await laptop.push();
    return { server, laptop };
  }
  async function finish(laptop: ReturnType<typeof createClient>, phone: ReturnType<typeof createClient>) {
    await phone.pull();
    await laptop.ack();
    for (let i = 0; i < 3; i++) for (const c of [phone, laptop]) await c.sync();
  }

  it("opens what is there, and its defaults do not replace the rest", async () => {
    const { server, laptop } = await uploading();
    laptop.serverGets();
    expect(Object.keys(server.docs)).toEqual(["data/tasks"]);
    const store = memory();
    const remote = { fetchAll: async () => ({ docs: structuredClone(server.docs), newest: { days: server.newest("days"), data: server.newest("data") } }) };
    const usage = { get: () => ({}) as never, add() {}, exceeded: () => false };
    const found = await openAccount(remote as never, store, "u", createEmptyState(DAY), usage);
    if (found.kind !== "cloud") throw new Error("nothing found");
    const phone = createClient(server, found.state, store, advance);
    phone.boot();
    await finish(laptop, phone);
    for (const c of [phone, laptop]) expect(values(c)).toEqual(right);
  });

  it("starts empty just before the upload lands, and takes what the other brought", async () => {
    const { server, laptop } = await uploading();
    const fresh = firstPlanner("fresh", createEmptyState(DAY));
    const store = memory();
    saveUserCopy(store, "u", fresh, {}, null);
    const phone = createClient(server, fresh, store, advance);
    phone.boot();
    await finish(laptop, phone);
    for (const c of [phone, laptop]) expect(values(c)).toEqual(right);
    expect(diffDocs(server.docs, toDocs(phone.state))).toEqual([]);
  });

  it("still keeps what was changed on the phone meanwhile", async () => {
    const { server, laptop } = await uploading();
    const fresh = firstPlanner("fresh", createEmptyState(DAY));
    const store = memory();
    saveUserCopy(store, "u", fresh, {}, null);
    const phone = createClient(server, fresh, store, advance);
    phone.boot();
    phone.edit((s) => ({ ...gainXp(s, 10), waterGoal: 6 }));
    await finish(laptop, phone);
    for (const { state } of [phone, laptop]) {
      expect([state.level, state.xp, state.waterGoal, state.dailyBudget]).toEqual([9, 87, 6, 4321]);
    }
  });
});

describe("a task finished in a day the server refuses", () => {
  const refuseDays = (names: string[]) =>
    names.some((n) => n.startsWith("days/")) ? { code: "permission-denied" } : null;
  const list = ({ state }: { state: PlannerState }) => state.tasks.map((t) => `${t.id}${t.done ? "*" : ""}`).sort();

  it("stays online among the open ones until the day is taken", async () => {
    const { server, a, b } = pair({ tasks: [task("T")] });
    await a.pull();
    server.reject = refuseDays;
    a.edit(tick("T"));
    await a.sync();
    a.edit(addTask("U"));
    await a.sync();
    await b.sync();
    expect(holding(server, "T")).toEqual(["data/tasks"]);
    expect(list(b)).toEqual(["T", "U"]);
    expect(list(a)).toEqual(["T*", "U"]);
    expect(a.report).toMatchObject({ syncStatus: "error" });

    // Nothing is sent again while nothing changes
    const attempts = server.attempts.length;
    for (let i = 0; i < 5; i++) await a.sync();
    expect(server.attempts.length).toBe(attempts);

    // The day is tried again once it changes, and takes the task with it
    server.reject = null;
    a.edit((s) => ({ ...s, waterGlasses: 1 }));
    await a.sync();
    await b.sync();
    expect(holding(server, "T")).toEqual([`days/${DAY}`]);
    expect(list(b)).toEqual(["T*", "U"]);
    expect(a.report).toMatchObject({ syncStatus: "saved", pendingCount: 0 });
  });

  it("is not lost either when it is the open list that is refused", async () => {
    const { server, a, b } = pair({ tasks: [task("T")] });
    await a.pull();
    a.edit(tick("T"));
    await a.sync();
    expect(holding(server, "T")).toEqual([`days/${DAY}`]);
    server.reject = (names) => (names.includes("data/tasks") ? { code: "permission-denied" } : null);
    a.edit((s) => ({ ...s, tasks: s.tasks.map((t) => ({ ...t, done: false })) }));
    await a.sync();
    a.edit((s) => ({ ...s, waterGlasses: 1 }));
    await a.sync();
    await b.sync();
    expect(holding(server, "T")).toEqual([`days/${DAY}`]);
    expect(b.state.waterGlasses).toBe(1);
    server.reject = null;
    a.edit(addTask("U"));
    await a.sync();
    await b.sync();
    expect(holding(server, "T")).toEqual(["data/tasks"]);
    expect(list(b)).toEqual(["T", "U"]);
  });
});

describe("opened, changed once and closed before the first answer", () => {
  const alive = (c: ReturnType<typeof createClient>) => c.listeners.filter((l) => l.alive).length;

  it("sends the change as soon as the answer comes, then stops listening", async () => {
    const { a: phone, b: laptop } = pair();
    phone.edit(addTask("quick"));
    await phone.hide();
    await phone.snap("days");
    expect(phone.ops).toHaveLength(0);
    await phone.snap("data");
    expect(phone.ops.length).toBeGreaterThan(0);
    expect(alive(phone)).toBe(0);
    await phone.ack();
    await laptop.pull();
    expect(laptop.state.tasks.map((t) => t.id)).toEqual(["quick"]);
  });

  it("does not listen for long, nor at all with nothing to send", async () => {
    const { a, b } = pair();
    await b.hide();
    expect(alive(b)).toBe(0);
    a.edit(addTask("quick"));
    await a.hide();
    expect(alive(a)).toBe(1);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(alive(a)).toBe(0);
    a.show();
    await a.sync();
    expect(a.report).toMatchObject({ syncStatus: "saved", pendingCount: 0 });
  });

  it("sends it when the page was hidden before sync had even loaded", async () => {
    const { a, b } = pair();
    a.engine.stop();
    a.edit(addTask("quick"));
    a.visible = false;
    a.boot();
    expect(alive(a)).toBe(1);
    await a.pull();
    await a.ack();
    expect(alive(a)).toBe(0);
    await b.pull();
    expect(b.state.tasks.map((t) => t.id)).toEqual(["quick"]);
  });

  it("keeps listening when shown again in that time", async () => {
    const { a, b } = pair();
    a.edit(addTask("quick"));
    await a.hide();
    a.show();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(alive(a)).toBe(1);
    await a.sync();
    await b.sync();
    expect(b.state.tasks.map((t) => t.id)).toEqual(["quick"]);
  });
});

describe("the day after a daily-limit pause", () => {
  it("listens again although nothing is waiting to be sent", () => {
    const { first, server } = pair();
    const store = memory();
    saveUserCopy(store, "u", first, structuredClone(server.docs), null);
    let day = DAY;
    let listeners = 0;
    let report: SyncReport | null = null;
    const usage = createUsage(memory(), "usage", () => day);
    const engine = createSync({
      uid: "u", store, usage,
      remote: { listen: () => { listeners += 1; return () => void (listeners -= 1); } } as never,
      host: { get: () => first, set() {}, online: () => true, visible: () => true, report: (r) => { report = r; } },
    });
    usage.add(DAILY_LIMIT, 1);
    engine.start();
    engine.changed();
    expect(listeners).toBe(0);
    expect(report).toMatchObject({ syncStatus: "paused" });
    day = "2027-03-11";
    engine.changed();
    expect(listeners).toBe(1);
    engine.stop();
  });
});
