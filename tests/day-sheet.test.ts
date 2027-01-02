import { describe, expect, it } from "vitest";
import { blankRecord, rollTo } from "../src/lib/day";
import { daySheet, latestRecordKey } from "../src/lib/daySheet";
import { createInitialState } from "../src/lib/seed";
import type { PlannerState, TaskItem } from "../src/lib/types";

const task = (id: string, done: boolean, date?: string): TaskItem => ({
  id, title: id, category: "Me", duration: "10m", done, starred: false, ...(date ? { date } : {}),
});

const state = (): PlannerState => {
  const s = createInitialState("2027-01-03");
  const [h] = s.habits;
  return {
    ...s,
    tasks: [task("open-dated", false, "2027-01-01"), task("open-undated", false)],
    laterTasks: [task("future", false, "2027-02-01")],
    days: {
      "2026-12-31": { ...blankRecord("2026-12-31"), tasks: [task("early", true, "2026-12-31")] },
      "2027-01-01": {
        ...blankRecord("2027-01-01"),
        mood: 3, focusMinutes: 50, focusSessions: 2, waterGlasses: 6, steps: 4200, habitsDone: [h.id, "gone"],
        tasks: [task("done", true)],
        blocks: [
          { id: "b2", title: "Late", startMin: 900, durationMin: 30, subtitle: "", tone: "blue", category: "Work" },
          { id: "b1", title: "Early", startMin: 500, durationMin: 30, subtitle: "", tone: "blue", category: "Work" },
        ],
        expenses: [
          { id: "e1", label: "Chai", amount: 0.1, category: "Food", time: "" },
          { id: "e2", label: "Auto", amount: 0.2, category: "Transport", time: "" },
        ],
      },
      "2027-01-02": { ...blankRecord("2027-01-02"), tasks: [task("finished-late", true, "2027-01-01")] },
    },
  };
};

describe("daySheet", () => {
  it("sums up a past day from its record", () => {
    const s = state();
    const sheet = daySheet(s, "2027-01-01")!;
    expect(sheet).toMatchObject({
      mood: 3, focusMinutes: 50, focusSessions: 2, previous: "2026-12-31", next: "2027-01-02",
      water: { glasses: 6, goal: s.waterGoal }, steps: { count: 4200, goal: s.stepsGoal }, spending: { total: 0.3 },
    });
    expect(sheet.blocks.map((b) => b.id)).toEqual(["b1", "b2"]);
    expect(sheet.tasksDone.map((t) => t.id)).toEqual(["done"]);
    expect(sheet.tasksNotDone.map((t) => t.id).sort()).toEqual(["finished-late", "open-dated"]);
    expect(sheet.tasksNotDone.every((t) => !t.done)).toBe(true);
    expect(sheet.habits).toHaveLength(s.habits.length);
    expect(sheet.habits.filter((h) => h.done).map((h) => h.id)).toEqual([s.habits[0].id]);
  });

  it("shows a planned block as done when its task was finished that day", () => {
    const s = state();
    s.days["2027-01-01"].blocks.push({ id: "plan-done", title: "done", startMin: 600, durationMin: 30, subtitle: "", tone: "blue", category: "Me" });
    expect(daySheet(s, "2027-01-01")!.blocks.find((b) => b.id === "plan-done")!.done).toBe(true);
  });

  it("is null without a record, for today and for days to come", () => {
    const s = state();
    for (const key of ["2026-12-01", "2027-01-03", "2027-01-04", "nonsense"]) expect(daySheet(s, key)).toBeNull();
    expect(latestRecordKey(s)).toBe("2027-01-02");
    expect(latestRecordKey({ ...s, days: {} })).toBeNull();
    expect(daySheet(s, "2026-12-31")!.previous).toBeNull();
    expect(daySheet(s, "2027-01-02")!.next).toBeNull();
  });

  it("does not change the planner, and reads a day made by the rollover", () => {
    const before = createInitialState("2027-01-01");
    const s = rollTo(before, "2027-01-02");
    const copy = structuredClone(s);
    expect(daySheet(s, "2027-01-01")!.blocks).toHaveLength(before.blocks.length);
    expect(s).toEqual(copy);
  });
});
