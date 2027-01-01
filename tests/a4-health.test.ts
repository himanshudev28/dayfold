/* A real account's gym: hidden starters, one's own exercises, and their sets and reps. */
import { createElement, type ComponentType } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ItemEditor } from "../src/components/shared/ItemEditor";
import { HealthView } from "../src/components/views/HealthView";
import { fromDocs, toDocs } from "../src/lib/cloud/shape";
import { rollTo, tickSet } from "../src/lib/day";
import { createDemo as createDemoV1 } from "../src/lib/demo/v1";
import { exerciseDetail, exerciseReps, isStarterRoutine, shownExercises } from "../src/lib/exercises";
import { itemExists, saveItem, type ItemValues } from "../src/lib/items";
import { validateState } from "../src/lib/persist";
import { removeOwn, restoreItem } from "../src/lib/remove";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";
import { fakePlanner } from "./helpers/planner";

const planner = vi.hoisted(() => ({ current: {} as object }));
vi.mock("@/lib/store", () => ({ usePlanner: () => planner.current }));
vi.mock("@/components/shared/Drawers", async (load) => ({
  ...(await load<typeof import("../src/components/shared/Drawers")>()),
  // The drawer itself opens in a portal, which a server render leaves out
  DrawerShell: ({ children }: { children: unknown }) => children,
}));

const DAY = "2027-03-10";
const NEXT = "2027-03-11";
const STARTER_IDS = ["ex1", "ex2", "ex3", "ex4", "ex5"];
let n = 0;

/** An account as it was first given the starters: all five, nothing ticked. */
const untouched = (): PlannerState => ({
  ...createEmptyState(DAY),
  exercises: createInitialState(DAY).exercises.map((e) => ({ ...e, sets: e.sets.map(() => false) })),
});
const add = (s: PlannerState, values: Partial<ItemValues["exercise"]> = {}, id?: string) =>
  saveItem(s, { kind: "exercise", id, values: { name: "Lunges", detail: "3 × 12 reps", sets: 3, ...values } }, () => `own${++n}`)!;
const shownIds = (s: PlannerState, demo = false) => shownExercises(s, demo).map((e) => e.id);

describe("starter routine", () => {
  it("is hidden from an account that never touched it, and stays saved", () => {
    const s = untouched();
    expect(isStarterRoutine(s)).toBe(true);
    expect(shownIds(s)).toEqual([]);
    expect(s.exercises.map((e) => e.id)).toEqual(STARTER_IDS);
  });
  it("shows in the demo", () => {
    expect(shownIds(untouched(), true)).toEqual(STARTER_IDS);
  });
  it("matches the starters that were really given out", () => {
    const old = createDemoV1(DAY).exercises.map((e) => ({ ...e, sets: e.sets.map(() => false) }));
    expect(isStarterRoutine({ exercises: old, days: {} })).toBe(true);
  });
  it("is the person's own after one tick today", () => {
    const s = tickSet(untouched(), "ex3", 1);
    expect(isStarterRoutine(s)).toBe(false);
    expect(shownIds(s)).toEqual(STARTER_IDS);
  });
  it("is the person's own after one tick on any earlier day", () => {
    const s = rollTo(tickSet(untouched(), "ex5", 0), NEXT);
    expect(s.exercises.some((e) => e.sets.some(Boolean))).toBe(false);
    expect(isStarterRoutine(s)).toBe(false);
  });
  it("stays hidden across days on which nothing was ticked", () => {
    expect(isStarterRoutine(rollTo(untouched(), NEXT))).toBe(true);
  });
  it.each([
    ["a name", { name: "Wall push-ups", detail: "3 × 12 reps · Chest, Arms", sets: 3 }],
    ["the reps", { name: "Push-ups", detail: "3 × 15 reps", sets: 3 }],
    ["the sets", { name: "Push-ups", detail: "3 × 12 reps · Chest, Arms", sets: 4 }],
  ])("is the person's own once %s was changed", (_, values) => {
    expect(isStarterRoutine(add(untouched(), values, "ex1"))).toBe(false);
  });
  it("never hides one's own exercises", () => {
    const s = add(untouched());
    expect(shownIds(s)).toEqual([s.exercises[5].id]);
  });
});

describe("own exercises", () => {
  it("are added, edited and kept by a sync", () => {
    let s = add(createEmptyState(DAY));
    const id = s.exercises.at(-1)!.id;
    s = tickSet(s, id, 0);
    s = add(s, { name: "Walking lunges", detail: exerciseDetail(4, "10"), sets: 4 }, id);
    expect(s.exercises.at(-1)).toMatchObject({ id, name: "Walking lunges", detail: "4 × 10 reps", sets: [true, false, false, false] });
    expect(validateState(structuredClone(s) as never, createEmptyState(DAY)).state.exercises).toEqual(s.exercises);
    expect(fromDocs(toDocs(s), s).exercises.at(-1)).toMatchObject({ id, detail: "4 × 10 reps", sets: [true, false, false, false] });
  });
  it("are deleted, and Undo puts them back where they were with their ticks", () => {
    let s = add(add(createEmptyState(DAY), { name: "One" }), { name: "Two" });
    const at = s.exercises.findIndex((e) => e.name === "One");
    const id = s.exercises[at].id;
    s = tickSet(s, id, 2);
    const result = removeOwn(s, "exercise", id)!;
    expect(itemExists(result.state, { kind: "exercise", id })).toBe(false);
    expect(restoreItem(result.state, result.removed).exercises).toEqual(s.exercises);
  });
});

describe("sets and reps", () => {
  it.each([
    [3, "12", "3 × 12 reps"],
    [3, " 8-12 ", "3 × 8-12 reps"],
    [2, "45 sec", "2 × 45 sec"],
    [1, "", "1 set"],
    [4, "", "4 sets"],
  ])("%i sets of '%s' reads '%s'", (sets, reps, detail) => {
    expect(exerciseDetail(sets, reps)).toBe(detail);
    expect(exerciseDetail(sets, exerciseReps(detail))).toBe(detail);
  });
  it("keeps a starter's weight and muscles when saved unchanged", () => {
    for (const e of createDemoV1(DAY).exercises) expect(exerciseDetail(e.sets.length, exerciseReps(e.detail))).toBe(e.detail);
  });
});


const words = (View: ComponentType, state: PlannerState, more: Record<string, unknown> = {}) => {
  planner.current = fakePlanner(state, more);
  return renderToString(createElement(View)).replace(/<!--.*?-->/g, "").replace(/&#x27;/g, "'");
};

describe("Health for an account and for the demo", () => {
  it("shows an account no built-in routine, gym ring or weekday", () => {
    const page = words(HealthView, untouched(), { owner: "user-1" });
    expect(page).toContain("No routine yet");
    expect(page).toContain("Meal ideas");
    for (const built of ["Push-ups", "Upper body", "Gym: ", "This week's meals", "23:15", "Muscles trained"]) {
      expect(page).not.toContain(built);
    }
    expect(page).not.toMatch(/uppercase"[^>]*>(Mon|Tue|Wed|Thu|Fri|Sat|Sun)</);
  });
  it("leaves the demo as it was", () => {
    const page = words(HealthView, createInitialState(DAY));
    for (const built of ["Push-ups", "Upper body + core", 'title="Gym: ', "This week's meals", "23:15", "Muscles trained"]) {
      expect(page.replace(/&#x27;/g, "'")).toContain(built);
    }
  });
});

describe("the budget form", () => {
  const form = (state: PlannerState, owner = "guest") => words(ItemEditor, state, { owner, editing: { kind: "budget" } });
  it("starts empty for an account with no budget set", () => {
    const page = form(createEmptyState(DAY), "user-1");
    expect(page).not.toMatch(/value="\d/);
  });
  it("shows the set budget, and the demo its own", () => {
    expect(form({ ...createEmptyState(DAY), monthBudget: 30000, dailyBudget: 500 }, "user-1")).toContain('value="30000"');
    const demo = createInitialState(DAY);
    expect(form(demo)).toContain(`value="${demo.dailyBudget}"`);
  });
});
