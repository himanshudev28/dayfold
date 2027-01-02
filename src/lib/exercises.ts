/** The gym routine: whose it is, and how one exercise's sets and reps are written. No React, no storage. */
import type { PlannerState, WorkoutExercise } from "./types";

/**
 * The five exercises every planner used to start with, as id, name, detail,
 * muscles and number of sets. A copy on purpose: the demo may change, what
 * people already have saved does not.
 */
const STARTERS: [string, string, string, string, number][] = [
  ["ex1", "Push-ups", "3 × 12 reps · Chest, Arms", "Chest,Arms", 3],
  ["ex2", "Dumbbell press", "3 × 10 × 8 kg · Shoulders, Arms", "Shoulders,Arms", 3],
  ["ex3", "Bent-over row", "3 × 10 × 10 kg · Upper back, Arms", "Upper back,Arms", 3],
  ["ex4", "Plank", "3 × 45 sec · Core", "Core", 3],
  ["ex5", "Goblet squat", "2 × 12 × 12 kg · Legs, Core", "Legs,Core", 2],
];
const STARTER_IDS = new Set(STARTERS.map(([id]) => id));

type Routine = Pick<PlannerState, "exercises" | "days">;

/** All five starters are still there as they were given, and no set of them was ever ticked. */
export function isStarterRoutine({ exercises, days }: Routine): boolean {
  const asGiven = STARTERS.every(([id, name, detail, muscles, sets]) => {
    const e = exercises.find((x) => x.id === id);
    return (
      !!e && e.name === name && e.detail === detail && e.muscles.join() === muscles &&
      e.sets.length === sets && !e.sets.some(Boolean)
    );
  });
  return asGiven && !Object.values(days).some((d) => [...STARTER_IDS].some((id) => d.exerciseSets[id]?.some(Boolean)));
}

/**
 * The routine to show. The demo shows all of it; anyone else does not see
 * starters they never touched. They are hidden, never deleted.
 */
export function shownExercises(state: Routine, demo: boolean): WorkoutExercise[] {
  return demo || !isStarterRoutine(state) ? state.exercises : state.exercises.filter((e) => !STARTER_IDS.has(e.id));
}

const PLAIN_COUNT = /^\d+(\s*[-–]\s*\d+)?$/;

/** "3 × 12 reps". Anything that is not a bare count stays as written: "3 × 45 sec". */
export function exerciseDetail(sets: number, reps: string): string {
  const text = reps.trim();
  if (!text) return sets === 1 ? "1 set" : `${sets} sets`;
  return `${sets} × ${PLAIN_COUNT.test(text) ? `${text} reps` : text}`;
}

/** What the Reps field starts with, so that saving it unchanged gives the same detail. */
export function exerciseReps(detail: string): string {
  if (/^\d+ sets?$/.test(detail)) return "";
  const rest = detail.replace(/^\d+ × /, "");
  const count = rest.replace(/ reps$/, "");
  return PLAIN_COUNT.test(count) ? count : rest;
}
