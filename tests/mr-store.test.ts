import { describe, expect, it } from "vitest";
import * as day from "../src/lib/day";
import { fromDocs, toDocs } from "../src/lib/cloud/shape";
import { createInitialState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";

const { rollTo } = day;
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
