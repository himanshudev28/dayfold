/** What the person calls their gym workout (`set.gymName` in data/extras). Pure. */
import { extrasOf, setExtra } from "../planner-docs";
import { cut } from "../prefs";
import type { PlannerState } from "../types";

export const GYM_NAME_MAX = 40;
const DEMO_NAME = "Upper body + core";

/** The name to show: their own, else the demo's in the demo, else none. */
export const gymName = (state: PlannerState, demo: boolean) => extrasOf(state).gymName || (demo ? DEMO_NAME : "");

const clean = (name: string) => cut(name.trim().replace(/\s+/g, " "), GYM_NAME_MAX).trim();

/** A blank name takes theirs back. */
export function setGymName(state: PlannerState, name: string): PlannerState {
  return setExtra(state, "gymName", clean(name));
}

/** Puts the old name back, unless it was changed again since. */
export function undoGymName(state: PlannerState, before: string, after: string): PlannerState {
  return extrasOf(state).gymName === clean(after) ? setExtra(state, "gymName", before) : state;
}
