import { describe, expect, it } from "vitest";
import { shownExercises } from "../src/lib/exercises";
import { loadState } from "../src/lib/persist";
import { movesFromExercises, starterFor } from "../src/lib/practice/catalog";
import {
  addBlock,
  addRoutineMove,
  addStarter,
  finishPractice,
  gapFor,
  practiceBlock,
  practiceHistory,
  removeMoves,
  removeRoutineMove,
  restoreRoutineMove,
  routineList,
  shiftRoutineMove,
  starterMoves,
  updateMove,
} from "../src/lib/practice/routines";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";

const TODAY = "2027-01-02";
const empty = () => createEmptyState(TODAY);
const demo = () => createInitialState(TODAY);
let n = 0;
const newId = () => `x${n++}`;
const names = (s: PlannerState, r: "yoga" | "gym" | "home", d = false) => routineList(s, r, d).moves.map((m) => m.name);

describe("the lists", () => {
  it("is empty in a real account and shows unsaved starters in the demo", () => {
    for (const r of ["yoga", "gym", "home"] as const) expect(routineList(empty(), r, false)).toEqual({ moves: [], sample: false });
    const s = demo();
    expect(routineList(s, "yoga", true)).toEqual({ moves: starterFor("yoga"), sample: true });
    expect(s.extras?.lists.yoga).toBeUndefined();
    expect(names(s, "gym", true)).toEqual(s.exercises.map((e) => e.name));
  });

  it("saves the demo's own copy on its first edit, and stays empty once emptied", () => {
    let s = updateMove(demo(), "yoga", true, "yoga-tree", { seconds: 50 });
    expect(routineList(s, "yoga", true).sample).toBe(false);
    expect(routineList(s, "yoga", true).moves.find((m) => m.id === "yoga-tree")?.seconds).toBe(50);
    for (const m of routineList(s, "yoga", true).moves) s = removeRoutineMove(s, "yoga", true, m.id)!.state;
    expect(routineList(s, "yoga", true)).toEqual({ moves: [], sample: false });
  });

  it("returns the same planner when an edit changes nothing", () => {
    const s = demo();
    expect(updateMove(s, "yoga", true, "yoga-tree", { seconds: 30 })).toBe(s);
    expect(updateMove(s, "yoga", true, "nope", { seconds: 5 })).toBe(s);
    expect(updateMove(s, "gym", true, s.exercises[0].id, { name: s.exercises[0].name })).toBe(s);
    expect(addRoutineMove(s, "home", true, { id: "a", name: "  " })).toBe(s);
    expect(shiftRoutineMove(s, "yoga", true, "yoga-mountain", -1)).toBe(s);
  });
});

describe.each(["yoga", "gym", "home"] as const)("editing %s", (routine) => {
  const filled = () => {
    let s = addRoutineMove(empty(), routine, false, { id: "a", name: "First", seconds: 20, sets: 1, restSec: 0 });
    s = addRoutineMove(s, routine, false, { id: "b", name: "Second", reps: 8, sets: 2, restSec: 30 });
    return s;
  };

  it("adds, renames, changes amounts, sets and rest", () => {
    let s = filled();
    expect(addRoutineMove(s, routine, false, { id: "a", name: "Again" })).toBe(s);
    s = updateMove(s, routine, false, "a", { name: "Bridge" });
    s = updateMove(s, routine, false, "a", { reps: 12 });
    s = updateMove(s, routine, false, "a", { sets: 3 });
    s = updateMove(s, routine, false, "a", { restSec: 45 });
    s = updateMove(s, routine, false, "b", { seconds: 90 });
    s = updateMove(s, routine, false, "b", { restSec: 0 });
    const [a, b] = routineList(s, routine, false).moves;
    expect(a).toMatchObject({ name: "Bridge", reps: 12, sets: 3, restSec: 45 });
    expect(a.seconds).toBeUndefined();
    expect(b).toMatchObject({ seconds: 90, sets: 2 });
    expect(b.reps).toBeUndefined();
    expect(b.restSec ?? 0).toBe(0);
  });

  it("keeps amounts within bounds", () => {
    let s = updateMove(filled(), routine, false, "a", { seconds: 999999 });
    s = updateMove(s, routine, false, "a", { sets: 500 });
    expect(routineList(s, routine, false).moves[0]).toMatchObject({ seconds: 3600, sets: 10 });
    expect(updateMove(s, routine, false, "a", { sets: Number.NaN })).toBe(s);
  });

  it("reorders, removes and puts back where it was", () => {
    const s = shiftRoutineMove(filled(), routine, false, "b", -1);
    expect(names(s, routine)).toEqual(["Second", "First"]);
    const gone = removeRoutineMove(s, routine, false, "b")!;
    expect(names(gone.state, routine)).toEqual(["First"]);
    const back = restoreRoutineMove(gone.state, gone.removed);
    expect(names(back, routine)).toEqual(["Second", "First"]);
    expect(restoreRoutineMove(back, gone.removed)).toBe(back);
  });

  it("takes the starter routine and gives back only that on Undo", () => {
    const own = filled();
    const added = starterMoves(routine, newId);
    const s = addStarter(own, routine, added);
    expect(routineList(s, routine, false).moves).toHaveLength(10);
    expect(addStarter(s, routine, added)).toBe(s);
    expect(names(removeMoves(s, routine, added.map((m) => m.id)), routine)).toEqual(["First", "Second"]);
  });
});

describe("the one gym list", () => {
  it("writes exercises the Health page can read, and they survive a reload", () => {
    const s = addStarter(empty(), "gym", starterMoves("gym", newId));
    const press = s.exercises.find((e) => e.name === "Dumbbell press")!;
    expect(press).toMatchObject({ detail: "2 × 10 reps · Shoulders, Arms", muscles: ["Shoulders", "Arms"], sets: [false, false], restSec: 60 });
    // what is read back is what the starter said
    const read = movesFromExercises(s.exercises);
    starterFor("gym").forEach((m, i) => expect(read[i]).toMatchObject({ name: m.name, sets: m.sets, ...(m.reps ? { reps: m.reps } : { seconds: m.seconds }) }));
    const stored = new Map([["dayfold_planner_v3", JSON.stringify(updateMove(s, "gym", false, press.id, { restSec: 90 }))]]);
    const loaded = loadState({ getItem: (k: string) => stored.get(k) ?? null, setItem: () => {}, removeItem: () => {} } as unknown as Storage, TODAY);
    expect(loaded.state.exercises.find((e) => e.id === press.id)?.restSec).toBe(90);
  });

  it("keeps today's ticks, the weight and the muscles through an edit", () => {
    const s = demo();
    const ex = { ...s.exercises[1], sets: [true, false, false] };
    const ticked = { ...s, exercises: [ex] };
    const after = updateMove(ticked, "gym", true, ex.id, { sets: 2 }).exercises[0];
    expect(after.sets).toEqual([true, false]);
    expect(after.detail).toBe("2 × 10 × 8 kg · Shoulders, Arms");
    expect(updateMove(ticked, "gym", true, ex.id, { restSec: 20 }).exercises[0].detail).toBe(ex.detail);
  });

  it("reorders around hidden starters without showing or losing them", () => {
    // a real account still holding the five old starters, which are hidden
    const old = { ...empty(), exercises: demo().exercises.slice(0, 5).map((e) => ({ ...e, sets: e.sets.map(() => false) })) };
    expect(shownExercises(old, false)).toEqual([]);
    let s = addRoutineMove(old, "gym", false, { id: "a", name: "A", reps: 5 });
    s = addRoutineMove(s, "gym", false, { id: "b", name: "B", reps: 5 });
    s = shiftRoutineMove(s, "gym", false, "b", -1);
    expect(names(s, "gym")).toEqual(["B", "A"]);
    expect(s.exercises).toHaveLength(7);
  });
});

describe("on the day", () => {
  const moves = starterFor("yoga"); // about 8 minutes: a quarter hour block
  const window = { from: 9 * 60, to: 21 * 60 };

  it("goes into the next free gap, or nowhere", () => {
    const s = { ...empty(), blocks: [{ ...practiceBlock("x", "yoga", moves, 600), id: "busy", durationMin: 60 }] };
    const block = gapFor(s, "yoga", moves, "practice-yoga-a", 9 * 60 + 50, window)!;
    expect(block).toMatchObject({ id: "practice-yoga-a", startMin: 660, title: "Yoga practice", category: "Health" });
    expect(block.durationMin % 15).toBe(0);
    expect(gapFor(s, "yoga", moves, "practice-yoga-a", 21 * 60, window)).toBeNull();
  });

  it("ticks the block put on the day, else adds a done one, and only once", () => {
    const planned = practiceBlock("practice-yoga-a", "yoga", moves, 1020);
    const s = addBlock(empty(), planned);
    const done = finishPractice(s, practiceBlock("practice-yoga-b", "yoga", moves, 600));
    expect(done.blocks).toHaveLength(1);
    expect(done.blocks[0]).toMatchObject({ id: "practice-yoga-a", done: true, startMin: 1020 });

    const added = finishPractice(empty(), planned);
    expect(added.blocks).toMatchObject([{ id: "practice-yoga-a", done: true }]);
    expect(finishPractice(added, planned)).toBe(added);
  });

  it("counts done practices of past days and today, by week", () => {
    const done = finishPractice(empty(), practiceBlock("practice-gym-a", "gym", moves, 600));
    const s = { ...done, days: { "2026-12-20": { ...({} as PlannerState["days"][string]), date: "2026-12-20", blocks: [{ ...done.blocks[0], id: "practice-home-z" }] } } };
    const history = practiceHistory(s);
    expect(history.total).toBe(2);
    expect(history.weeks.map((w) => [w.week, w.total])).toEqual([["2026-12-28", 1], ["2026-12-14", 1]]);
  });
});

describe("changing only the sets of a gym exercise", () => {
  const detailAfter = (detail: string, sets: number) => {
    const s: PlannerState = { ...empty(), exercises: [{ id: "a", name: "Pull-ups", detail, muscles: [], sets: [true, false, false], tone: "sky" }] };
    return updateMove(s, "gym", false, "a", { sets }).exercises[0].detail;
  };

  it.each([
    ["3 × to failure · Back", 4, "4 × to failure · Back"],
    ["3 × 8-12 reps · Legs", 4, "4 × 8-12 reps · Legs"],
    ["3 × 10 reps each side · Legs, Core", 2, "2 × 10 reps each side · Legs, Core"],
    ["3 × 10 × 8 kg · Arms", 5, "5 × 10 × 8 kg · Arms"],
    ["3 sets of 10", 4, "4 sets of 10"],
    ["3 sets · Back", 1, "1 set · Back"],
    ["1 set", 3, "3 sets"],
    ["to failure · Back", 4, "4 × to failure · Back"],
    ["45 sec · Core", 2, "2 × 45 sec · Core"],
  ])("keeps the words of %s", (before, sets, after) => {
    expect(detailAfter(before, sets)).toBe(after);
  });
});
