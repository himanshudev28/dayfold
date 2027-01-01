import { describe, expect, it } from "vitest";
import { createEmptyState } from "../src/lib/seed";
import { applyLate, pushLater, undoLate } from "../src/lib/plan/late";
import type { ScheduleBlock } from "../src/lib/types";

const block = (id: string, startMin: number, durationMin = 60, done?: boolean): ScheduleBlock => ({
  id, title: id, startMin, durationMin, subtitle: "", tone: "blue", category: "Work", ...(done && { done }),
});
const push = (blocks: ScheduleBlock[], extra: Partial<Parameters<typeof pushLater>[0]> = {}) =>
  pushLater({ blocks, events: [], nowMin: 600, by: 30, ...extra });
const to = (r: ReturnType<typeof pushLater>) => Object.fromEntries(r.moves.map((m) => [m.id, m.to]));

describe("pushLater", () => {
  it("moves only what has not started and is not done or unticked", () => {
    const blocks = [block("past", 480), block("running", 570), block("now", 600), block("done", 900, 60, true), block("kept", 1000), block("a", 700)];
    expect(push(blocks, { keep: ["kept"] })).toEqual({ moves: [{ id: "a", from: 700, to: 730 }], stays: [] });
  });

  it("goes right after something fixed, and shifts later ones only as needed", () => {
    const events = [block("meet", 750)]; // 12:30-13:30
    const r = push([block("a", 690), block("b", 780, 30), block("c", 900, 30)], { events });
    // a would be 12:00-13:00; b must follow a; c has room to move just 30
    expect(to(r)).toEqual({ a: 810, b: 870, c: 930 });
  });

  it("goes after a running block that reaches into its new place", () => {
    expect(to(push([block("running", 570, 120), block("a", 660)], { by: 15 }))).toEqual({ a: 690 });
  });

  it("never puts a later block ahead of an earlier one", () => {
    const events = [block("e1", 810, 30), block("e2", 885, 30)];
    const r = push([block("a", 735, 75), block("b", 840, 30)], { events, by: 15 });
    // b would fit at 14:15, before a's new 15:15
    expect(to(r)).toEqual({ a: 915, b: 990 });
  });

  it("leaves blocks that ran side by side side by side", () => {
    expect(to(push([block("a", 700), block("b", 700), block("c", 730)]))).toEqual({ a: 730, b: 730, c: 760 });
  });

  it("keeps a block that would end after midnight, and works the rest out again", () => {
    // late stays at 23:00, so a (22:00 + 30) now hits it, would end after midnight, and stays too
    const r = push([block("a", 1320), block("late", 1380), block("early", 700)], { nowMin: 600 });
    expect(r.stays).toEqual(["a", "late"]);
    expect(to(r)).toEqual({ early: 730 });
  });

  it("may end exactly at midnight", () => {
    expect(to(push([block("a", 1350)]))).toEqual({ a: 1380 });
  });

  it("has nothing to push", () => {
    expect(push([block("past", 480)])).toEqual({ moves: [], stays: [] });
    expect(push([block("a", 700)], { by: 0 }).moves).toEqual([]);
  });
});

describe("apply and Undo", () => {
  const state = {
    ...createEmptyState("2027-01-04"),
    currentDate: "2027-01-04",
    blocks: [block("a", 700), block("b", 900)],
  };
  const { moves } = push(state.blocks);

  it("restores exactly", () => {
    const done = applyLate(state, moves);
    expect(done.state.blocks.map((b) => b.startMin)).toEqual([730, 930]);
    expect(undoLate(done.state, done.undo)).toEqual(state);
  });

  it("restores only where the moved time is still there, on the same day", () => {
    const done = applyLate(state, moves);
    const dragged = { ...done.state, blocks: [{ ...done.state.blocks[0], startMin: 800 }, done.state.blocks[1]] };
    expect(undoLate(dragged, done.undo).blocks.map((b) => b.startMin)).toEqual([800, 900]);
    const tomorrow = { ...done.state, currentDate: "2027-01-05" };
    expect(undoLate(tomorrow, done.undo)).toBe(tomorrow);
  });

  it("leaves a block that changed since the list was made", () => {
    const changed = { ...state, blocks: [block("a", 705), block("b", 900)] };
    const done = applyLate(changed, moves);
    expect(done.state.blocks.map((b) => b.startMin)).toEqual([705, 930]);
    expect(done.undo.moves.map((m) => m.id)).toEqual(["b"]);
  });
});
