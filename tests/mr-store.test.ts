import { describe, expect, it } from "vitest";
import * as day from "../src/lib/day";
import { billDue } from "../src/components/views/billDue";
import { fromDocs, toDocs } from "../src/lib/cloud/shape";
import { nudgeCandidates } from "../src/lib/nudges";
import { createInitialState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";

const { rollTo, toggleHabit } = day;
/** The planner as another device, or the next sync, rebuilds it. */
const synced = (s: PlannerState) => fromDocs(structuredClone(toDocs(s)), s);

describe("a scheduled task ticked by mistake", () => {
  const passport = {
    id: "p", title: "Renew passport", category: "Me", duration: "15m", done: false, starred: false, date: "2027-01-15",
  };
  const start = (): PlannerState => ({ ...createInitialState("2026-12-27"), laterTasks: [passport] });
  const inList = (s: PlannerState) => s.tasks.find((t) => t.id === "p");

  it("is finished today, and goes back to its day when unticked", () => {
    const ticked = day.tickTask(start(), "p");
    expect(ticked.laterTasks).toEqual([]);
    expect(inList(ticked)).toEqual({ ...passport, done: true });

    const back = day.tickTask(ticked, "p");
    expect(back.laterTasks).toEqual([passport]);
    expect(inList(back)).toBeUndefined();
    // Not carried from day to day, and there on the day itself
    expect(inList(rollTo(back, "2026-12-28"))).toBeUndefined();
    expect(inList(rollTo(back, "2027-01-15"))).toEqual(passport);
  });

  it("keeps its day through a sync, and its place among the later tasks", () => {
    const others = [{ ...passport, id: "a", date: "2027-01-02" }, { ...passport, id: "z", date: "2027-02-01" }];
    const s = { ...start(), laterTasks: [others[0], passport, others[1]] };
    const back = day.tickTask(synced(day.tickTask(s, "p")), "p");
    expect(back.laterTasks.map((t) => t.id)).toEqual(["a", "p", "z"]);
  });

  it("stays in today's list once its day has come, and stays finished if left ticked", () => {
    const due = rollTo(start(), "2027-01-15");
    expect(inList(day.tickTask(day.tickTask(due, "p"), "p"))).toEqual(passport);
    const done = rollTo(day.tickTask(start(), "p"), "2027-01-15");
    expect(inList(done)).toBeUndefined();
    expect(done.laterTasks).toEqual([]);
    expect(done.days["2026-12-27"].tasks.map((t) => t.id)).toContain("p");
  });
});

describe("a habit's streak", () => {
  const MON = "2027-01-04";
  const WED = "2027-01-06";
  /** Water with a run of `n` days up to Monday, older than any record, then Tuesday missed. */
  const missedTuesday = (n = 30) => {
    const s = createInitialState(MON);
    const habits = s.habits.map((h) => ({ ...h, days: Array(7).fill(false), streak: n - 1, run: { n: n - 1, on: "2027-01-03" } }));
    return rollTo(rollTo(toggleHabit({ ...s, habits }, "h1", 0), "2027-01-05"), WED);
  };
  const streak = (s: PlannerState) => s.habits[0].streak;
  const tick = (s: PlannerState, ...days: number[]) => days.reduce((next, i) => toggleHabit(next, "h1", i), s);
  /** No ticks and no streak, on the given day. */
  const blank = (today: string) => {
    const s = createInitialState(today);
    return { ...s, days: {}, habits: s.habits.map((h) => ({ ...h, streak: 0, days: Array(7).fill(false) })) };
  };

  it("is the same whichever day is filled in first", () => {
    expect(streak(missedTuesday())).toBe(0);
    expect(streak(tick(missedTuesday(), 1, 2))).toBe(32);
    expect(streak(tick(missedTuesday(), 2, 1))).toBe(32);
    // Today ticked and taken back, once or twice, does not wipe the old run
    expect(streak(tick(missedTuesday(), 2, 2, 1))).toBe(31);
    expect(streak(tick(missedTuesday(), 2, 2, 2, 1))).toBe(32);
  });

  it("finds the old run again after a night, a sync and a second gap", () => {
    const wed = synced(tick(missedTuesday(), 2));
    expect(streak(wed)).toBe(1);
    const thu = rollTo(wed, "2027-01-07");
    expect(streak(tick(thu, 1))).toBe(32);
    expect(streak(tick(thu, 1, 3))).toBe(33);
    const fri = tick(rollTo(thu, "2027-01-08"), 4); // Thursday missed as well
    expect(streak(fri)).toBe(1);
    expect(streak(tick(fri, 3))).toBe(3);
    expect(streak(tick(fri, 3, 1))).toBe(34);
    expect(streak(tick(fri, 1, 3))).toBe(34);
  });

  it("stops at a day that is unticked, and is whole again when it is ticked", () => {
    let s = blank(MON);
    for (let i = 0; i < 5; i += 1) s = tick(i ? rollTo(s, `2027-01-0${4 + i}`) : s, i);
    expect(streak(s)).toBe(5);
    expect(streak(tick(s, 3))).toBe(1);
    expect(streak(tick(s, 3, 3))).toBe(5);
    expect(streak(tick(s, 0))).toBe(4);
    // The same in the middle of a run that is older than the records
    const long = tick(missedTuesday(), 1, 2);
    expect(streak(tick(long, 0))).toBe(2);
    expect(streak(tick(long, 0, 1, 1, 0))).toBe(32);
  });

  it("does not count days that ended before yesterday", () => {
    const sunday = tick(blank("2027-01-10"), 0, 1, 2);
    expect(streak(sunday)).toBe(0);
    expect(streak(rollTo(sunday, "2027-01-11"))).toBe(0);
    expect(streak(tick(sunday, 3, 4, 5))).toBe(6);
  });

  it("goes on from last week, and by one a day in the demo", () => {
    const s = createInitialState("2026-12-26");
    for (const [i, h] of s.habits.entries()) {
      expect(toggleHabit(s, h.id, 5).habits[i].streak).toBe(h.streak + 1);
      expect(toggleHabit(toggleHabit(s, h.id, 5), h.id, 5).habits[i].streak).toBe(h.streak);
    }
    const sunday = tick(blank("2027-01-03"), 5, 6);
    const tuesday = rollTo(rollTo(sunday, "2027-01-04"), "2027-01-05");
    expect(streak(tick(tuesday, 1, 0))).toBe(4);
  });
});

describe("a bill paid before its month begins", () => {
  const bill = (s: PlannerState, id = "bl2") => s.bills.find((b) => b.id === id)!;
  /** 31 December in a planner started on the 27th: rent (the 2nd) is next due in January. */
  const newYearsEve = () => rollTo(createInitialState("2026-12-27"), "2026-12-31");

  it("stays paid on the 1st, until the month after", () => {
    expect(billDue(bill(newYearsEve()), "2026-12-31").label).toBe("Due in 2 days");
    const paid = day.tickBill(newYearsEve(), "bl2");
    expect(bill(paid)).toMatchObject({ paid: true, paidMonth: "2027-01" });
    const january = rollTo(paid, "2027-01-01");
    expect(bill(january)).toMatchObject({ paid: true, paidMonth: "2027-01" });
    expect(bill(synced(january))).toMatchObject({ paid: true, paidMonth: "2027-01" });
    expect(bill(rollTo(january, "2027-02-01")).paid).toBe(false);
    expect(bill(rollTo(paid, "2027-02-01")).paid).toBe(false);
  });

  it("can be taken back, and a bill due this month is paid for this month only", () => {
    expect(bill(day.tickBill(day.tickBill(newYearsEve(), "bl2"), "bl2"))).toMatchObject({ paid: false, paidMonth: "" });
    const paid = day.tickBill(newYearsEve(), "bl1");
    expect(bill(paid, "bl1")).toMatchObject({ paid: true, paidMonth: "2026-12" });
    expect(bill(rollTo(paid, "2027-01-01"), "bl1").paid).toBe(false);
    // A clock that ran ahead and was put right
    expect(bill(rollTo(rollTo(paid, "2027-03-01"), "2026-12-31"), "bl1").paid).toBe(true);
  });
});

describe("XP", () => {
  const points = (s: PlannerState) => s.level * 100 + s.xp;
  const start = () => createInitialState("2026-12-27");
  const later = { ...start().tasks[0], id: "later", date: "2027-01-15" };

  /** What each tick is worth, on and off again. */
  const ticks: Record<string, [number, (s: PlannerState) => PlannerState]> = {
    task: [10, (s) => day.tickTask(s, "t1")],
    "task for a later day": [10, (s) => day.tickTask(s, "later")],
    habit: [8, (s) => toggleHabit(s, "h1", 6)],
    bill: [10, (s) => day.tickBill(s, "bl1")],
    milestone: [15, (s) => day.tickMilestone(s, s.goals[0].id, s.goals[0].milestones.at(-1)!.id)],
    "gym set": [5, (s) => day.tickSet(s, "ex-open", 1)],
  };
  for (const [name, [amount, tick]] of Object.entries(ticks)) {
    it(`is given for a ${name} and taken back with it`, () => {
      const open = { ...start().exercises[0], id: "ex-open", sets: [true, false, false] };
      const s: PlannerState = { ...start(), laterTasks: [later], exercises: [open] };
      const on = tick(s);
      expect(points(on) - points(s)).toBe(amount);
      expect(points(tick(on))).toBe(points(s));
      let many = s;
      for (let i = 0; i < 10; i += 1) many = tick(many);
      expect(points(many)).toBe(points(s));
    });
  }

  it("borrows from the level, and never goes below the start", () => {
    const at = (level: number, xp: number) => ({ ...start(), level, xp });
    expect(day.gainXp(at(16, 5), -10)).toMatchObject({ level: 15, xp: 95 });
    expect(day.gainXp(at(16, 95), 10)).toMatchObject({ level: 17, xp: 5 });
    expect(day.gainXp(at(1, 5), -10)).toMatchObject({ level: 1, xp: 0 });
  });

  it("is given for each glass that counts, and for nothing past 12", () => {
    const s = { ...start(), waterGlasses: 0 };
    const one = day.addGlasses(s, 1, "09:00");
    expect(points(one) - points(s)).toBe(4);
    expect(points(day.addGlasses(one, -1, "09:01"))).toBe(points(s));
    const three = day.addGlasses(s, 3, "09:00");
    expect(points([1, 2, 3].reduce((next) => day.addGlasses(next, -1, "09:05"), three))).toBe(points(s));

    const full = { ...s, waterGlasses: 12, waterLastTime: "20:00" };
    expect(day.addGlasses(full, 1, "21:00")).toBe(full);
    expect(day.addGlasses(s, -1, "09:00")).toBe(s);
    expect(day.addGlasses({ ...full, waterGlasses: 11 }, 3, "21:00").waterGlasses).toBe(12);
  });
});

describe("a new habit", () => {
  const journal = (s: PlannerState) => s.habits.find((h) => h.id === "h5")!;

  it("stops being new with its first streak, in planners saved before too", () => {
    const s = createInitialState("2026-12-27");
    expect(journal(s).isNew).toBe(true);
    const ticked = toggleHabit(s, "h5", 6);
    expect(journal(ticked)).toMatchObject({ streak: 1, isNew: false });
    expect(journal(synced(rollTo(ticked, "2026-12-28")))).toMatchObject({ streak: 1, isNew: false });

    const saved = { ...ticked, habits: ticked.habits.map((h) => ({ ...h, isNew: true })) };
    expect(journal(toggleHabit(rollTo(saved, "2026-12-28"), "h5", 0))).toMatchObject({ streak: 2, isNew: false });
    // Nothing to show yet: still new
    expect(journal(rollTo(s, "2026-12-28")).isNew).toBe(true);
    expect(journal(toggleHabit(s, "h5", 1)).isNew).toBe(true);
  });
});

describe("the time of the last glass", () => {
  it("goes with the last glass taken back, and is kept while there are others", () => {
    const s = { ...createInitialState("2026-12-27"), waterGlasses: 0, waterLastTime: "" };
    const two = day.addGlasses(day.addGlasses(s, 1, "08:00"), 1, "09:00");
    expect(two.waterLastTime).toBe("09:00");
    expect(day.addGlasses(two, -1, "09:01").waterLastTime).toBe("09:00");
    const none = day.addGlasses(two, -2, "09:01");
    expect(none).toMatchObject({ waterGlasses: 0, waterLastTime: "" });
    expect(synced(none).waterLastTime).toBe("");
    const water = nudgeCandidates(none, "2026-12-27", 10 * 60 + 30).find((n) => n.kind === "water");
    expect(water?.body).toBe("No water logged yet today");
  });
});
