/** The water and step goals and the sleep times, as typed on the Health page. Pure. */
import type { PlannerState } from "../types";

export const GOALS = {
  // A day counts at most 12 glasses (addGlasses), so no goal may be higher
  waterGoal: { min: 1, max: 12, step: 1 },
  stepsGoal: { min: 1000, max: 50000, step: 500 },
} as const;
export type GoalKey = keyof typeof GOALS;

/** The number typed, rounded to the step, or null when it is not one or is out of range. */
export function readGoal(key: GoalKey, text: string): number | null {
  const { min, max, step } = GOALS[key];
  const plain = text.replace(/[\s,]/g, "");
  if (!/^\d+(\.\d+)?$/.test(plain)) return null;
  const n = Math.round(Number(plain) / step) * step;
  return n >= min && n <= max ? n : null;
}

export function setGoal(state: PlannerState, key: GoalKey, value: number): PlannerState {
  return state[key] === value ? state : { ...state, [key]: value };
}

/** Puts the old goal back, unless it was changed again since. */
export function undoGoal(state: PlannerState, key: GoalKey, before: number, after: number): PlannerState {
  return state[key] === after ? setGoal(state, key, before) : state;
}

/* The range of the sleep dial: bed from 20:00, wake until 10:00 the next morning */
const FIRST = 20 * 60;
const LAST = 34 * 60;
const onDial = (min: number) => (min < 14 * 60 ? min + 1440 : min);
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

const minutes = (text: string) => {
  const m = TIME.exec(text);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

export type Night = { bedMin: number; wakeMin: number };

/** Two "HH:MM" fields as a night, or why not. */
export function readNight(bed: string, wake: string): Night | { problem: string } {
  const b = minutes(bed);
  const w = minutes(wake);
  if (b === null || w === null) return { problem: "Enter both times." };
  const [from, to] = [onDial(b), onDial(w)];
  if (from < FIRST || from > LAST || to < FIRST || to > LAST) return { problem: "Use times between 20:00 and 10:00." };
  if (to - from < 60) return { problem: "Wake time must be at least an hour after bedtime." };
  return { bedMin: b, wakeMin: w };
}

type Slept = Pick<PlannerState, "sleepBedMin" | "sleepWakeMin" | "sleepSetOn">;

export function setNight(state: PlannerState, { bedMin, wakeMin }: Night): PlannerState {
  return { ...state, sleepBedMin: bedMin, sleepWakeMin: wakeMin, sleepSetOn: state.currentDate };
}

/** Takes a night back, unless the times or the day moved on since. */
export function undoNight(state: PlannerState, before: Slept, day: string, after: Night): PlannerState {
  if (state.currentDate !== day || state.sleepBedMin !== after.bedMin || state.sleepWakeMin !== after.wakeMin) return state;
  const { sleepSetOn, ...rest } = state;
  void sleepSetOn;
  return {
    ...rest,
    sleepBedMin: before.sleepBedMin,
    sleepWakeMin: before.sleepWakeMin,
    ...(before.sleepSetOn !== undefined && { sleepSetOn: before.sleepSetOn }),
  };
}
