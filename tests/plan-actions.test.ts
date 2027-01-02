import { describe, expect, it } from "vitest";
import {
  clampStart,
  freeStarts,
  keyStart,
  moveBlockTo,
  moveToTomorrow,
  undoMove,
  undoTomorrow,
} from "../src/lib/plan/actions";
import { createEmptyState } from "../src/lib/seed";
import type { PlannerState, ScheduleBlock, TaskItem } from "../src/lib/types";

const TODAY = "2027-03-10";
const block = (startMin: number, durationMin = 60, id = "a"): ScheduleBlock => ({
  id, title: id, startMin, durationMin, subtitle: "", tone: "blue", category: "Work",
});
const task = (id: string, date?: string): TaskItem => ({
  id, title: id, category: "Work", duration: "30m", done: false, starred: false, ...(date && { date }),
});
const day = (more: Partial<PlannerState>): PlannerState => ({ ...createEmptyState(TODAY), ...more });

describe("where a block may go", () => {
  it("ends by midnight, anywhere in the day", () => {
    expect(clampStart(1500, 60)).toBe(1380);
    expect(clampStart(-30, 60)).toBe(0);
    expect(clampStart(1320, 60)).toBe(1320);
  });

  it("moves a quarter hour sideways and a row up or down", () => {
    expect(keyStart(block(1260), "ArrowRight", 360)).toBe(1275);
    expect(keyStart(block(360), "ArrowLeft", 360)).toBe(345);
    expect(keyStart(block(540), "ArrowDown", 180)).toBe(720);
    expect(keyStart(block(540), "ArrowUp", 360)).toBe(180);
    expect(keyStart(block(1380), "ArrowRight", 360)).toBeNull();
    expect(keyStart(block(1200), "ArrowDown", 360)).toBe(1380);
    expect(keyStart(block(0), "ArrowUp", 360)).toBeNull();
    expect(keyStart(block(600), "Enter", 360)).toBeNull();
  });

  it("never takes a late block back when it is moved later", () => {
    expect(keyStart(block(1410), "ArrowRight", 360)).toBeNull();
    expect(keyStart(block(1410), "ArrowLeft", 360)).toBe(1380);
  });
});

describe("moving a block", () => {
  it("goes past 22:00, and Undo restores only a block still where it was put", () => {
    const state = day({ blocks: [block(600), block(700, 60, "b")] });
    const moved = moveBlockTo(state, "a", 1380)!;
    expect(moved.state.blocks[0].startMin).toBe(1380);
    expect(moved.state.blocks[1]).toBe(state.blocks[1]);
    expect(undoMove(moved.state, moved.undo)).toEqual(state);
    const again = moveBlockTo(moved.state, "a", 900)!.state;
    expect(undoMove(again, moved.undo)).toBe(again);
    expect(undoMove({ ...moved.state, currentDate: "2027-03-11" }, moved.undo).blocks[0].startMin).toBe(1380);
  });

  it("says nothing changed for the same place or a block that is gone", () => {
    const state = day({ blocks: [block(600)] });
    expect(moveBlockTo(state, "a", 600)).toBeNull();
    expect(moveBlockTo(state, "zz", 700)).toBeNull();
  });
});

describe("move to tomorrow", () => {
  const state = day({
    tasks: [task("a"), task("b", TODAY), task("c")],
    laterTasks: [task("far", "2027-04-01")],
  });

  it("dates them tomorrow, and Undo is exact", () => {
    const { state: next, undo } = moveToTomorrow(state, ["a", "b"]);
    expect(next.tasks.map((t) => t.id)).toEqual(["c"]);
    expect(next.laterTasks.map((t) => [t.id, t.date])).toEqual([
      ["a", "2027-03-11"], ["b", "2027-03-11"], ["far", "2027-04-01"],
    ]);
    expect(undoTomorrow(next, undo)).toEqual(state);
  });

  it("keeps an edit made since, and does nothing on a new day", () => {
    const { state: next, undo } = moveToTomorrow(state, ["a"]);
    const renamed = { ...next, laterTasks: next.laterTasks.map((t) => (t.id === "a" ? { ...t, title: "new" } : t)) };
    expect(undoTomorrow(renamed, undo).tasks[0].title).toBe("new");
    const tomorrow = { ...next, currentDate: "2027-03-11" };
    expect(undoTomorrow(tomorrow, undo)).toBe(tomorrow);
    expect(undoTomorrow(state, undo)).toBe(state);
  });
});

describe("the times Place at... offers", () => {
  it("gives the first gap, then each later hour that fits", () => {
    expect(freeStarts([block(1290, 90)], 60, 1190)).toEqual([1200, 1380]);
    expect(freeStarts([block(1200, 75)], 30, 1200).slice(0, 3)).toEqual([1275, 1320, 1380]);
    expect(freeStarts([], 60, 1400)).toEqual([]);
  });
});
