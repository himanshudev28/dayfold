import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ROUTINES, addMove, movesFromExercises, picFor, removeMove, renameMove, setAmount, shiftMove,
  starterFor,
} from "../src/lib/practice/catalog";
import { exerciseDetail } from "../src/lib/exercises";
import { INITIAL_STATE } from "../src/lib/seed";

describe("starters", () => {
  it("has 8 moves a routine, each timed or counted, with a picture that exists", () => {
    const all = ROUTINES.flatMap((r) => {
      expect(starterFor(r)).toHaveLength(8);
      return starterFor(r);
    });
    expect(new Set(all.map((m) => m.id)).size).toBe(24);
    for (const m of all) {
      expect(Boolean(m.seconds) !== Boolean(m.reps)).toBe(true);
      expect(existsSync(`public${m.pic}`)).toBe(true);
      expect(picFor(m.name)).toBe(m.pic);
    }
  });

  it("gives fresh copies", () => {
    starterFor("yoga")[0].name = "x";
    expect(starterFor("yoga")[0].name).toBe("Mountain pose");
  });
});

describe("picFor", () => {
  it("ignores case, plurals, hyphens and apostrophes", () => {
    for (const n of ["push up", "PUSHUPS", "Push-Up"]) expect(picFor(n)).toBe("/practice/gym-push-up.webp");
    expect(picFor("crunch")).toBe("/practice/home-crunch.webp");
    expect(picFor("Lunge")).toBe("/practice/home-lunge.webp");
    expect(picFor("childs pose")).toBe("/practice/yoga-child.webp");
    expect(picFor("Goblet squats")).toBe("/practice/gym-goblet-squat.webp");
    for (const n of ["Pull-ups", "", "constructor"]) expect(picFor(n)).toBeUndefined();
  });
});

describe("movesFromExercises", () => {
  it("reads the five demo exercises", () => {
    const moves = movesFromExercises(INITIAL_STATE.exercises);
    expect(moves.map(({ name, sets, reps, seconds, kg }) => [name, sets, reps, seconds, kg])).toEqual([
      ["Push-ups", 3, 12, undefined, undefined],
      ["Dumbbell press", 3, 10, undefined, 8],
      ["Bent-over row", 3, 10, undefined, 10],
      ["Plank", 3, undefined, 45, undefined],
      ["Goblet squat", 2, 12, undefined, 12],
    ]);
    expect(moves.every((m) => m.pic && m.restSec === 60)).toBe(true);
  });

  it("reads what a person may have typed", () => {
    const read = (detail: string, sets = 3) => {
      const [m] = movesFromExercises([
        { id: "x", name: "Mine", detail, muscles: [], sets: Array(sets).fill(false), tone: "sky" },
      ]);
      return [m.sets, m.reps, m.seconds, m.kg];
    };
    expect(read("3 × 8-12 reps")).toEqual([3, 8, undefined, undefined]);
    expect(read("2 x 2 min")).toEqual([2, undefined, 120, undefined]);
    expect(read("3 × 10 × 2.5kg")).toEqual([3, 10, undefined, 2.5]);
    expect(read("4 sets", 4)).toEqual([4, undefined, undefined, undefined]);
    expect(read("3 × to failure")).toEqual([3, undefined, undefined, undefined]);
    expect(read("45 sec", 2)).toEqual([2, undefined, 45, undefined]);
    expect(read("3 × 400 m run")).toEqual([3, undefined, undefined, undefined]); // metres, not minutes
    expect(read("", 0)).toEqual([1, undefined, undefined, undefined]);
  });

  it("reads decimals, clock times, sides and longer ways of writing sets", () => {
    const read = (reps: string) => {
      const [m] = movesFromExercises([
        { id: "x", name: "Mine", detail: exerciseDetail(3, reps), muscles: [], sets: [], tone: "sky" },
      ]);
      return [m.reps, m.seconds];
    };
    for (const t of ["1.5 min", "1,5 min", "1:30", "1:30 min", "1 min 30 sec", "1 min and 30 seconds"]) {
      expect([t, ...read(t)]).toEqual([t, undefined, 90]);
    }
    for (const t of ["12 each side", "12 per side", "12 per leg", "10, 8, 6", "10,8,6", "10,8"]) {
      expect([t, ...read(t)]).toEqual([t, t.startsWith("12") ? 12 : 10, undefined]);
    }
    for (const t of ["2.5 km", "5 km", "1.5", "1:3", "1:30:00", "25:99", "10 per minute", "100000 reps", "2000 min"]) {
      expect([t, ...read(t)]).toEqual([t, undefined, undefined]);
    }
  });

  it("reads hand-written sets, and drops numbers too large to restore", () => {
    const read = (detail: string) => {
      const [m] = movesFromExercises([{ id: "x", name: "Mine", detail, muscles: [], sets: [], tone: "sky" }]);
      return [m.sets, m.reps, m.seconds, m.kg];
    };
    for (const d of ["3 sets of 12", "3 sets x 12", "3 sets × 12", "3 x12"]) {
      expect([d, ...read(d)]).toEqual([d, 3, 12, undefined, undefined]);
    }
    expect(read("3 × 10 × 2,5 kg")).toEqual([3, 10, undefined, 2.5]);
    expect(read("100000 × 10 × 100000 kg")).toEqual([1, 10, undefined, undefined]);
  });
});

describe("edits", () => {
  const list = starterFor("home").slice(0, 3);
  const ids = (l: typeof list) => l.map((m) => m.id);
  const [a, b, c] = ids(list);

  it("adds, with a picture when the name is known", () => {
    const out = addMove(list, { id: "n", name: " wall sits ", seconds: 20 });
    expect(out[3]).toEqual({ id: "n", name: "wall sits", seconds: 20, pic: "/practice/home-wall-sit.webp" });
    expect(addMove(list, { id: "n", name: "  " })).toBe(list);
    expect(addMove(list, { id: a, name: "Twice" })).toBe(list);
    expect(list).toHaveLength(3);
  });

  it("renames, and keeps the picture for an unknown name", () => {
    expect(renameMove(list, a, "Star jumps")[0]).toMatchObject({ name: "Star jumps", pic: list[0].pic });
    expect(renameMove(list, a, " ")).toBe(list);
    expect(renameMove(list, "no", "x")).toBe(list);
  });

  it("changes seconds or reps, never both", () => {
    const out = setAmount(list, a, { reps: 15 });
    expect([out[0].reps, out[0].seconds]).toEqual([15, undefined]);
    expect(list[0].seconds).toBe(30);
    for (const n of [0, -1, NaN, 90_000]) expect(setAmount(list, a, { seconds: n })).toBe(list);
    expect(addMove(list, { id: "big", name: "Long", seconds: 90_000 })).toBe(list);
  });

  it("moves up and down and removes", () => {
    expect(ids(shiftMove(list, b, -1))).toEqual([b, a, c]);
    expect(ids(shiftMove(list, b, 1))).toEqual([a, c, b]);
    expect(shiftMove(list, a, -1)).toBe(list);
    expect(shiftMove(list, c, 1)).toBe(list);
    expect(ids(removeMove(list, b))).toEqual([a, c]);
    expect(removeMove(list, "no")).toBe(list);
  });
});
