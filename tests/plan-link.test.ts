import { describe, expect, it } from "vitest";
import { rollTo, tickTask } from "../src/lib/day";
import { createEmptyState } from "../src/lib/seed";
import {
  blockIdFor, dayBlocks, deleteLinked, removeBlock, renameLinked, restoreBlock, restoreLinked, taskIdOf,
} from "../src/lib/plan/link";
import type { PlannerState, ScheduleBlock, TaskItem } from "../src/lib/types";

const DAY = "2027-01-04";
const NEXT = "2027-01-05";
const task = (id: string, extra: Partial<TaskItem> = {}): TaskItem => ({
  id, title: `Task ${id}`, category: "Work", duration: "30m", done: false, starred: false, ...extra,
});
const block = (id: string, extra: Partial<ScheduleBlock> = {}): ScheduleBlock => ({
  id, title: `Saved ${id}`, startMin: 600, durationMin: 30, subtitle: "", tone: "blue", category: "Work", ...extra,
});
const planner = (extra: Partial<PlannerState> = {}): PlannerState => ({
  ...createEmptyState(DAY), currentDate: DAY, ...extra,
});
const one = () => planner({ tasks: [task("a")], blocks: [block("plan-a"), block("own")] });

describe("ids", () => {
  it("carries the task in the block id", () => {
    expect(blockIdFor("t-1")).toBe("plan-t-1");
    expect(taskIdOf("plan-t-1")).toBe("t-1");
    expect(taskIdOf("block-plan-1")).toBeNull();
  });
});

describe("dayBlocks today", () => {
  it("takes done and title from the task, and leaves other blocks alone", () => {
    const state = one();
    const [planned, own] = dayBlocks(state);
    expect(planned).toMatchObject({ title: "Task a", done: false });
    expect(own).toBe(state.blocks[1]);
    expect(dayBlocks(tickTask(state, "a"))[0].done).toBe(true);
  });

  it("ignores an older window's tick on the block, and keeps its move", () => {
    const state = planner({ tasks: [task("a")], blocks: [block("plan-a", { done: true, startMin: 900 })] });
    expect(dayBlocks(state)[0]).toMatchObject({ done: false, startMin: 900 });
  });

  it("hides, without deleting, a block whose task is gone or moved later", () => {
    const moved = planner({ laterTasks: [task("a", { date: NEXT })], blocks: [block("plan-a"), block("plan-gone")] });
    expect(dayBlocks(moved)).toEqual([]);
    expect(moved.blocks).toHaveLength(2);
    // Moved in the task list only
    const dated = planner({ tasks: [task("a", { date: NEXT })], blocks: [block("plan-a")] });
    expect(dayBlocks(dated)).toEqual([]);
  });

  it("shows a scheduled task ticked early as done", () => {
    const state = planner({ laterTasks: [task("a", { date: NEXT })], blocks: [block("plan-a")] });
    expect(dayBlocks(tickTask(state, "a"))[0].done).toBe(true);
  });

  it("finds a task finished on another day", () => {
    const yesterday = rollTo(planner({ tasks: [task("a", { done: true })] }), NEXT);
    const state = { ...yesterday, blocks: [block("plan-a")] };
    expect(dayBlocks(state)[0]).toMatchObject({ title: "Task a", done: true });
  });
});

describe("dayBlocks for a past day", () => {
  it("shows the saved title, done only if finished that day", () => {
    const start = planner({
      tasks: [task("a"), task("b")],
      blocks: [block("plan-a", { done: true }), block("plan-b"), block("plan-gone"), block("own", { done: true })],
    });
    let state = rollTo(tickTask(start, "b"), NEXT);
    state = renameLinked(tickTask(state, "a"), "a", "New name"); // finished a day late
    expect(dayBlocks(state, DAY).map((b) => [b.title, b.done])).toEqual([
      ["Saved plan-a", false],
      ["Saved plan-b", true],
      ["Saved plan-gone", false],
      ["Saved own", true],
    ]);
    expect(dayBlocks(state, "2020-02-02")).toEqual([]);
  });
});

describe("rename, delete and Undo", () => {
  it("renames both, and only when there is a task", () => {
    const state = one();
    const next = renameLinked(state, "a", "  New  ");
    expect(next.tasks[0].title).toBe("New");
    expect(next.blocks[0].title).toBe("New");
    expect(renameLinked(state, "a", " ")).toBe(state);
    expect(renameLinked(state, "nope", "x")).toBe(state);
  });

  it("deletes both and Undo is exact", () => {
    const state = planner({ tasks: [task("a"), task("b")], blocks: [block("x"), block("plan-a"), block("y")] });
    const gone = deleteLinked(state, "a")!;
    expect(gone.state.tasks.map((t) => t.id)).toEqual(["b"]);
    expect(gone.state.blocks.map((b) => b.id)).toEqual(["x", "y"]);
    expect(restoreLinked(gone.state, gone.removed)).toEqual(state);
    expect(restoreLinked(state, gone.removed)).toEqual(state); // pressed twice
    expect(deleteLinked(state, "nope")).toBeNull();
  });

  it("brings back only the task after midnight", () => {
    const gone = deleteLinked(one(), "a")!;
    const back = restoreLinked(rollTo(gone.state, NEXT), gone.removed);
    expect(back.tasks.map((t) => t.id)).toEqual(["a"]);
    expect(back.blocks).toEqual([]);
  });

  it("removes a block alone, keeping the task, with Undo", () => {
    const state = one();
    const gone = removeBlock(state, "plan-a")!;
    expect(gone.state.tasks).toBe(state.tasks);
    expect(restoreBlock(gone.state, gone.removed)).toEqual(state);
    expect(removeBlock(state, "nope")).toBeNull();
  });
});
