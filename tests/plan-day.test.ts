import { describe, expect, it } from "vitest";
import { createEmptyState } from "../src/lib/seed";
import { applyPlan, busyToday, planDay, planMinutes, toPlan, undoPlan } from "../src/lib/plan/planDay";
import type { PlannerState, ScheduleBlock, TaskItem } from "../src/lib/types";

const DAY = "2027-01-04";
const task = (id: string, duration = "30m", extra: Partial<TaskItem> = {}): TaskItem => ({
  id, title: `Task ${id}`, category: "Work", duration, done: false, starred: false, ...extra,
});
const block = (id: string, startMin: number, durationMin: number): ScheduleBlock => ({
  id, title: id, startMin, durationMin, subtitle: "", tone: "blue", category: "Work",
});
const planner = (extra: Partial<PlannerState> = {}): PlannerState => ({
  ...createEmptyState(DAY), currentDate: DAY, ...extra,
});
const starts = (r: ReturnType<typeof planDay>) => r.placed.map((b) => [b.id, b.startMin, b.durationMin]);

describe("planMinutes", () => {
  it("reads lengths, up to the quarter hour, else 30", () => {
    expect(["1h 30m", "2h", "1.5h", "45m", "90 min", "1 hr", "10m", "5m"].map(planMinutes)).toEqual(
      [90, 120, 90, 45, 90, 60, 15, 15],
    );
    expect(["", "soon", "0m", "2 meetings", "45"].map(planMinutes)).toEqual([30, 30, 30, 30, 30]);
  });
});

describe("toPlan", () => {
  it("is today's open tasks with no block, starred first", () => {
    const state = planner({
      tasks: [
        task("a"), task("done", "30m", { done: true }), task("b", "30m", { starred: true }),
        task("planned"), task("later", "30m", { date: "2027-01-09" }), task("c"),
      ],
      laterTasks: [task("d", "30m", { date: "2027-01-09" })],
      blocks: [block("plan-planned", 600, 30)],
    });
    expect(toPlan(state).map((t) => t.id)).toEqual(["b", "a", "c"]);
  });
});

describe("planDay", () => {
  it("starts at 09:00, or now rounded up to 15", () => {
    expect(starts(planDay({ tasks: [task("a")], busy: [], nowMin: 420 }))).toEqual([["plan-a", 540, 30]]);
    expect(starts(planDay({ tasks: [task("a")], busy: [], nowMin: 661 }))).toEqual([["plan-a", 675, 30]]);
    expect(starts(planDay({ tasks: [task("a")], busy: [], nowMin: 660 }))).toEqual([["plan-a", 660, 30]]);
  });

  it("takes the earliest gap that holds all of it, and a later short one fills the gap left", () => {
    // Busy 09:30-10:00 and 10:40-12:00, so there are 30 and 40 minute gaps
    const busy = [block("y", 640, 80), block("x", 570, 30)];
    const result = planDay({ tasks: [task("long", "1h"), task("short", "30m"), task("mid", "30m")], busy, nowMin: 0 });
    expect(starts(result)).toEqual([["plan-long", 720, 60], ["plan-short", 540, 30], ["plan-mid", 600, 30]]);
  });

  it("starts on a quarter hour after something that ends off one", () => {
    expect(starts(planDay({ tasks: [task("a")], busy: [block("x", 540, 20)], nowMin: 0 }))[0][1]).toBe(570);
  });

  it("sends what does not fit to noRoom and tries the next", () => {
    const busy = [block("x", 540, 660)]; // free from 20:00
    const result = planDay({ tasks: [task("big", "2h"), task("a", "1h"), task("b")], busy, nowMin: 0 });
    expect(starts(result)).toEqual([["plan-a", 1200, 60]]);
    expect(result.noRoom.map((t) => t.id)).toEqual(["big", "b"]);
  });

  it("handles an oversize task, a full day and the evening", () => {
    expect(planDay({ tasks: [task("a", "13h")], busy: [], nowMin: 0 }).noRoom).toHaveLength(1);
    expect(planDay({ tasks: [task("a")], busy: [block("x", 0, 1440)], nowMin: 0 }).placed).toEqual([]);
    expect(planDay({ tasks: [task("a")], busy: [], nowMin: 1260 }).noRoom).toHaveLength(1);
    expect(starts(planDay({ tasks: [task("a")], busy: [], nowMin: 1230 }))).toEqual([["plan-a", 1230, 30]]);
  });

  it("works around blocks and timed events, and ignores events without a time", () => {
    const state = planner({
      tasks: [task("a")],
      blocks: [block("x", 540, 60)],
      calendarEvents: [
        { id: "e", date: DAY, time: "10:00", title: "Call", category: "Work", tone: "blue", kind: "event" },
        { id: "f", date: DAY, title: "All day", category: "Work", tone: "blue", kind: "event" },
        { id: "g", date: "2027-01-05", time: "11:00", title: "Tomorrow", category: "Work", tone: "blue", kind: "event" },
      ],
    });
    expect(starts(planDay({ tasks: toPlan(state), busy: busyToday(state), nowMin: 0 }))).toEqual([["plan-a", 660, 30]]);
  });

  it("makes a block in the task's category, or Work", () => {
    const { placed } = planDay({ tasks: [task("a", "30m", { category: "Health" }), task("b", "30m", { category: "Errand" })], busy: [], nowMin: 0 });
    expect(placed[0]).toMatchObject({ title: "Task a", category: "Health", subtitle: "" });
    expect(placed[1].category).toBe("Work");
    expect(placed[0]).not.toHaveProperty("done");
  });
});

describe("apply and Undo", () => {
  const state = planner({ tasks: [task("a"), task("b")], blocks: [block("x", 540, 60)] });
  const run = (s: PlannerState) => applyPlan(s, planDay({ tasks: toPlan(s), busy: busyToday(s), nowMin: 0 }).placed);

  it("adds nothing when pressed twice, even with a stale list", () => {
    const first = run(state);
    expect(first.undo.ids).toEqual(["plan-a", "plan-b"]);
    const second = run(first.state);
    expect(second.state).toBe(first.state);
    expect(second.undo.ids).toEqual([]);
    expect(planDay({ tasks: state.tasks, busy: busyToday(first.state), nowMin: 0 }).placed).toEqual([]);
    const stale = planDay({ tasks: state.tasks, busy: busyToday(state), nowMin: 0 }).placed;
    expect(applyPlan(first.state, stale).state).toBe(first.state);
  });

  it("removes only what it added, keeping later changes", () => {
    const first = run(state);
    expect(undoPlan(first.state, first.undo)).toEqual(state);
    const edited = { ...first.state, blocks: [...first.state.blocks, block("new", 900, 30)] };
    expect(undoPlan(edited, first.undo).blocks.map((b) => b.id)).toEqual(["x", "new"]);
    const tomorrow = { ...first.state, currentDate: "2027-01-05" };
    expect(undoPlan(tomorrow, first.undo)).toBe(tomorrow);
  });
});
