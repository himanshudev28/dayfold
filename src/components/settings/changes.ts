/** The changes the Settings page makes to the planner. Pure: each is for the store's `change`. */
import { prefsOf, setPref } from "@/lib/planner-docs";
import { TODAY_TILES, writePrefs } from "@/lib/prefs";
import { formatClock } from "@/lib/schedule";
import type { PlannerState } from "@/lib/types";

/** `list` with `id` in it or not, everything else as it was (also ids a later version knows). */
const withId = (list: string[], id: string, there: boolean) =>
  there ? (list.includes(id) ? list : [...list, id]) : list.filter((x) => x !== id);

export const showPage = (state: PlannerState, id: string, show: boolean) =>
  setPref(state, "hiddenPages", withId(prefsOf(state).hiddenPages, id, !show));

export const showCard = (state: PlannerState, id: string, show: boolean) =>
  setPref(state, "hiddenCards", withId(prefsOf(state).hiddenCards, id, !show));

export function showTile(state: PlannerState, id: string, show: boolean): PlannerState {
  const next = withId(prefsOf(state).tiles ?? TODAY_TILES.map((t) => t.id), id, show);
  // All of them is the same as no choice, which also takes in a tile added later
  return setPref(state, "tiles", TODAY_TILES.every((t) => next.includes(t.id)) ? null : next);
}

export const STEP = 15;
export const MIN_SPAN = 120;
const DAY = 24 * 60;

/** Planning hours after one end was chosen: the other end gives way to keep two hours between them. */
export function hoursAfter(from: number, to: number, end: "from" | "to", value: number) {
  if (end === "from") {
    const start = Math.min(value, DAY - MIN_SPAN);
    return { dayFrom: start, dayTo: Math.max(to, start + MIN_SPAN) };
  }
  const finish = Math.max(value, MIN_SPAN);
  return { dayFrom: Math.min(from, finish - MIN_SPAN), dayTo: finish };
}

/* Both ends in one write: one at a time could leave no day between them, which is refused */
export function setHours(state: PlannerState, end: "from" | "to", value: number): PlannerState {
  const { dayFrom, dayTo } = prefsOf(state);
  const prefs = writePrefs(state.prefs, hoursAfter(dayFrom, dayTo, end, value));
  return JSON.stringify(prefs) === JSON.stringify(state.prefs) ? state : { ...state, prefs };
}

/** Every quarter hour from `first` to `last`, with the stored value even when it is not one of them. */
export function hourChoices(first: number, last: number, current: number): number[] {
  const out = Array.from({ length: (last - first) / STEP + 1 }, (_, i) => first + i * STEP);
  return out.includes(current) ? out : [...out, current].sort((a, b) => a - b);
}

/** 1260 -> "21:00", and the end of the day is "24:00", not "00:00". */
export const hourLabel = (min: number) => (min === DAY ? "24:00" : formatClock(min));
