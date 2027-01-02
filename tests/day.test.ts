import { describe, expect, it } from "vitest";
import { addDays, toKey, weekdayIndex } from "../src/lib/dates";
import { monthSpend, recordFor, rollTo, settle, toggleHabit, weekRecords } from "../src/lib/day";
import { createInitialState, INITIAL_STATE, SEED_ANCHOR, SPEND_CATEGORIES } from "../src/lib/seed";

const sat = () => createInitialState("2026-12-26");

describe("seed", () => {
  it("is the demo on the anchor date", () => {
    const s = INITIAL_STATE;
    expect(s.currentDate).toBe(SEED_ANCHOR);
    expect(s.gardenFlowers).toEqual([3, 4, 2, 5, 3, 2, 0]);
    expect(s.habits[0].days).toEqual([true, true, true, true, true, false, false]);
    expect(s.habits[2].days).toEqual([true, false, true, true, true, false, false]);
    expect(weekRecords(s).map((r) => r?.steps ?? null)).toEqual([6240, 8410, 5120, 9830, 4280, 4280, null]);
    expect(weekRecords(s).map((r) => (r ? +(r.focusMinutes / 60).toFixed(1) : null))).toEqual([
      3.8, 4.1, 2.9, 3.4, 3.6, 0.8, null,
    ]);
    expect(s.bills.map((b) => b.dueDay)).toEqual([27, 1, 3, 9, 14, 21, 24]);
    expect(s.trips.map((t) => t.dates)).toEqual(["10–17 Jan 2027", "14–16 Mar 2027", "12–26 Oct 2027"]);
    expect(s.journalEntries[0]).toMatchObject({ date: "17 Dec", dateKey: "2026-12-17" });
  });

  it("keeps the same chart values as before for month spend", () => {
    const m = monthSpend(INITIAL_STATE, "2026-12");
    for (const c of SPEND_CATEGORIES) expect(m.byCategory[c.name]).toBe(c.amount);
    expect(["07", "08", "09", "10", "11"].map((n) => monthSpend(INITIAL_STATE, `2026-${n}`).total)).toEqual([
      36400, 41200, 33800, 38600, 31900,
    ]);
  });

  it("shifts every date to another today", () => {
    const s = createInitialState("2027-03-03"); // Wednesday
    expect(s.currentDate).toBe("2027-03-03");
    expect(Object.keys(s.days).sort()).toEqual([
      "2027-02-25", "2027-02-26", "2027-02-27", "2027-02-28", "2027-03-01", "2027-03-02",
    ]);
    expect(s.calendarEvents.find((e) => e.id === "ce16")?.date).toBe("2027-03-06");
    expect(s.gardenFlowers).toEqual([5, 3, 2, 0, 0, 0, 0]);
    expect(s.weekPlan["2027-03-03"].map((c) => c.id)).toEqual(["w11"]);
    expect(s.goalExtras.goal1.target).toBe("2027-05-20");
    expect(monthSpend(s, "2027-02").total).toBe(31900);
  });
});

describe("rollTo", () => {
  it("does nothing for the same day", () => {
    const s = sat();
    expect(rollTo(s, s.currentDate)).toBe(s);
  });

  it("archives and starts the next day", () => {
    const s = { ...sat(), todayMood: 3, gratitude: ["sun", "", ""], gratitudeStreak: 4, gratitudeRun: undefined };
    const n = rollTo(s, "2026-12-27");
    expect(rollTo(n, "2026-12-27")).toBe(n);
    const rec = n.days["2026-12-26"];
    expect(rec).toMatchObject({ steps: 4280, waterGlasses: 3, mood: 3, flowers: 2, focusMinutes: 50 });
    expect(rec.tasks.map((t) => t.id)).toEqual(["t2", "t7"]);
    expect(rec.expenses).toHaveLength(3);
    expect(n.tasks.map((t) => t.id)).toEqual(["t1", "t3", "t4", "t5", "t6"]);
    expect(n).toMatchObject({
      blocks: [], notes: [], expenses: [], waterGlasses: 0, steps: 0, waterLastTime: "",
      focusSessionsDone: 0, focusMinutesToday: 0, todayMood: null, gratitude: ["", "", ""],
      gratitudeStreak: 4, sleepBedMin: s.sleepBedMin,
    });
    expect(Object.values(n.plate)).toEqual([0, 0, 0, 0]);
    expect(n.exercises.every((e) => e.sets.every((x) => !x))).toBe(true);
    expect(n.habits.every((h) => !h.doneToday && !h.days[6])).toBe(true);
    // Nothing was ticked on Saturday
    expect(n.habits.every((h) => h.streak === 0)).toBe(true);
    expect(n.contacts[0].daysSince).toBe(10);
    expect(n.bills.every((b) => !b.paid)).toBe(true);
  });

  it("keeps a streak when the habit was done the day before", () => {
    const n = rollTo(toggleHabit(sat(), "h1", 5), "2026-12-27");
    expect(n.habits[0].streak).toBe(13);
    expect(n.habits[0].days[5]).toBe(true);
    expect(n.habits[1].streak).toBe(0);
  });

  it("applies a multi-day gap over a new week, month and year", () => {
    const s = sat();
    s.gratitudeStreak = 3;
    s.bills[0].paid = true;
    s.birthdays[0].gifts[0].done = true;
    const n = rollTo(s, "2027-01-05"); // 10 days, Tuesday
    expect(n.contacts[0].daysSince).toBe(19);
    expect(n.plants[1].daysUntilWater).toBe(-2);
    expect(n.trips[0].daysAway).toBe(5);
    expect(n.birthdays[0]).toMatchObject({ turns: 35, daysLeft: 358, dateLabel: "29 Dec · turns 35" });
    expect(n.birthdays[0].gifts[0].done).toBe(false);
    expect(n.birthdays[1]).toMatchObject({ turns: 9, daysLeft: 9 });
    expect(n.bills[0].paid).toBe(false);
    expect(n.gratitudeStreak).toBe(0);
    expect(n.habits[0].days).toEqual(Array(7).fill(false));
    expect(n.gardenFlowers).toEqual(Array(7).fill(0));
    expect(monthSpend(n, "2026-12").total).toBe(29100);
    expect(monthSpend(n, "2027-01").total).toBe(0);
  });

  it("ignores a clock one day earlier", () => {
    const s = sat();
    expect(rollTo(s, "2026-12-25")).toBe(s);
  });

  it("opens an earlier day from its record, shifting countdowns, and comes back", () => {
    const s = sat();
    const back = rollTo(s, "2026-12-23");
    expect(back.currentDate).toBe("2026-12-23");
    expect(back.steps).toBe(5120);
    expect(back.focusMinutesToday).toBe(174);
    expect(back.days["2026-12-23"]).toBeUndefined();
    // Three days earlier: the same real dates, three days further away
    expect(back.contacts[0].daysSince).toBe(s.contacts[0].daysSince - 3);
    expect(back.trips[0].daysAway).toBe(s.trips[0].daysAway + 3);
    expect(weekRecords(back).slice(3)).toEqual([null, null, null, null]);
    expect(monthSpend(back, "2026-12").total).toBe(29100);

    const again = rollTo(back, "2026-12-26");
    expect(again.steps).toBe(4280);
    expect(again.blocks).toEqual(s.blocks);
    expect(again.contacts).toEqual(s.contacts);
    expect(again.expenses).toEqual(s.expenses);
    expect(again.tasks.map((t) => t.id).sort()).toEqual(s.tasks.map((t) => t.id).sort());
    expect(again.gardenFlowers).toEqual(s.gardenFlowers);
    expect(monthSpend(again, "2026-12").total).toBe(29100);
  });
});

describe("habits, records, spend, focus", () => {
  it("keeps a past-day tick across a rollover and ignores future days", () => {
    const s = sat();
    expect(toggleHabit(s, "h2", 6)).toBe(s);
    const t = toggleHabit(s, "h2", 4);
    expect(t.days["2026-12-25"].habitsDone).toContain("h2");
    expect(rollTo(t, "2026-12-27").habits[1].days[4]).toBe(true);
  });

  it("builds today live", () => {
    const s = { ...sat(), steps: 999 };
    expect(recordFor(s, s.currentDate)?.steps).toBe(999);
    expect(recordFor(s, "2020-01-01")).toBeNull();
  });

  it("adds new expenses to the month", () => {
    const s = sat();
    s.expenses = [...s.expenses, { id: "x", label: "x", amount: 0.1, category: "Fun", time: "10:00" }];
    expect(monthSpend(s, "2026-12").total).toBe(29100.1);
    expect(monthSpend(rollTo(s, "2026-12-28"), "2026-12").byCategory.Fun).toBe(3100.1);
  });

  const running = (endsAt: Date) => {
    const s = sat();
    s.focusTimer = { mode: 50, taskId: "t1", endsAt: endsAt.getTime(), secondsLeft: 3000 };
    return s;
  };

  it("credits a finished timer exactly once", () => {
    const s = running(new Date(2026, 11, 26, 10, 0));
    expect(settle(s, new Date(2026, 11, 26, 9, 59), toKey)).toBe(s);
    const n = settle(s, new Date(2026, 11, 26, 10, 1), toKey);
    expect(n).toMatchObject({ focusMinutesToday: 100, focusSessionsDone: 3, xp: 56 });
    expect(n.gardenFlowers[5]).toBe(3);
    expect(n.focusTimer).toMatchObject({ endsAt: null, secondsLeft: 3000 });
    expect(settle(n, new Date(2026, 11, 26, 10, 2), toKey)).toBe(n);
  });

  it("credits the day the timer ended when reopened later", () => {
    const n = settle(running(new Date(2026, 11, 27, 0, 20)), new Date(2026, 11, 29, 9, 0), toKey);
    expect(n.currentDate).toBe("2026-12-29");
    expect(n.days["2026-12-27"]).toMatchObject({ focusMinutes: 50, flowers: 1 });
    expect(n.days["2026-12-26"]).toMatchObject({ focusMinutes: 50, flowers: 2 });
    expect(n.focusMinutesToday).toBe(0);
  });

  it("walks a whole year of days across DST changes", () => {
    let s = sat();
    for (let i = 1; i <= 370; i += 1) s = rollTo(s, addDays("2026-12-26", i));
    expect(s.currentDate).toBe("2027-12-31");
    expect(Object.keys(s.days)).toHaveLength(376);
    expect(weekdayIndex(s.currentDate)).toBe(4);
    expect(s.contacts[0].daysSince).toBe(9 + 370);
    expect(s.birthdays[0].daysLeft).toBeGreaterThanOrEqual(0);
  });
});
