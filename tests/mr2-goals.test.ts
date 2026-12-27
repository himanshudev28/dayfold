/* What is kept beside a goal, saved under no goal: Firestore refuses a field without a name, and all of Plans with it. */
import { describe, expect, it } from "vitest";
import { diffDocs, type Docs } from "../src/lib/cloud/merge";
import { fromDocs, toDocs } from "../src/lib/cloud/shape";
import { setGoalExtras } from "../src/lib/day";
import { loadState, STORAGE_KEY } from "../src/lib/persist";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import type { GoalExtras, PlannerState } from "../src/lib/types";
import { memory } from "./helpers/cloud";

const TODAY = "2026-12-27";
const extras = (notes: string): GoalExtras => ({ target: "2027-06-01", notes, order: ["m1"], habitIds: null });

const namesIn = (value: unknown): string[] =>
  typeof value === "object" && value !== null
    ? Object.entries(value).flatMap(([key, v]) => (Array.isArray(value) ? namesIn(v) : [key, ...namesIn(v)]))
    : [];
/** Every field name the sync would send, in the paths and inside the values. */
const sent = (base: Docs, s: PlannerState) =>
  diffDocs(base, toDocs(s)).flatMap(({ changes }) => changes.flatMap(({ path, value }) => [...path, ...namesIn(value)]));

/** Both kinds of planner, as the earlier version left them. */
const stuck = {
  fresh: { ...createEmptyState(TODAY), goalExtras: { "": extras("lost") } },
  used: { ...createInitialState(TODAY), goalExtras: { goal1: extras("mine"), "": extras("lost") } },
} satisfies Record<string, PlannerState>;

describe("a goal without an id", () => {
  it("gets nothing saved, nor does one that is not there", () => {
    const fresh = createEmptyState(TODAY);
    expect(setGoalExtras(fresh, "", extras("x"))).toBe(fresh);
    const demo = createInitialState(TODAY);
    for (const id of ["", "gone"]) expect(setGoalExtras(demo, id, extras("x"))).toBe(demo);
    const saved = setGoalExtras(demo, "goal1", extras("x"));
    expect(saved.goalExtras).toEqual({ ...demo.goalExtras, goal1: extras("x") });
  });

  it("sends no empty path, from a fresh planner or from one already stuck", () => {
    for (const s of [createEmptyState(TODAY), createInitialState(TODAY), ...Object.values(stuck)]) {
      // To an empty account, and to one that has all but what is beside the goals
      const { "data/plans": plans, ...others } = toDocs({ ...s, goalExtras: {} });
      for (const base of [{}, { ...others, "data/plans": plans }]) expect(sent(base, s)).not.toContain("");
    }
    // What belongs to a goal is still sent
    expect(sent(toDocs({ ...stuck.used, goalExtras: {} }), stuck.used)).toContain("goal1");
  });

  it("is gone from a stuck planner once it has synced", () => {
    for (const s of Object.values(stuck)) expect(Object.keys(fromDocs(toDocs(s), s).goalExtras)).not.toContain("");
  });

  it("is dropped on opening, without calling the planner damaged", () => {
    for (const [name, s] of Object.entries(stuck)) {
      const store = memory();
      store.setItem(STORAGE_KEY, JSON.stringify(s));
      const { state, problem, canSave } = loadState(store, TODAY);
      expect([name, problem, canSave]).toEqual([name, null, true]);
      expect([...store.data.keys()]).toEqual([STORAGE_KEY]); // no copy put aside
      const { "": lost, ...kept } = s.goalExtras as Record<string, GoalExtras>;
      expect(lost.notes).toBe("lost");
      expect(state).toEqual({ ...s, goalExtras: kept });
    }
  });

  it("still tells when something of a real goal cannot be read", () => {
    const store = memory();
    store.setItem(STORAGE_KEY, JSON.stringify({ ...stuck.used, goalExtras: { goal1: 5, "": 5 } }));
    expect(loadState(store, TODAY)).toMatchObject({ problem: "repaired", canSave: true, state: { goalExtras: {} } });
  });
});
