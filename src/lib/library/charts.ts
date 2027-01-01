/**
 * The reading charts: pages a day over the last two and twelve weeks. An account
 * is drawn from the pages it recorded. The demo adds them on top of its built-in
 * history, which is dated back from the day the demo was made. Pure.
 */
import { addDays, diffDays } from "../dates";
import { demoDay } from "../day";
import { extrasOf } from "../planner-docs";
import type { PlannerState } from "../types";

export const HEAT_DAYS = 84;
export const BAR_DAYS = 14;

/* Demo history: the 14 and 84 days that end on the day the demo was made */
const DEMO_BARS = [22, 35, 18, 0, 41, 30, 26, 12, 38, 44, 20, 0, 33, 14];
const DEMO_HEAT = [
  38, 51, 24, 4, 0, 19, 0, 5, 38, 39, 22, 35, 48, 0, 0, 14, 21, 2, 8, 41, 44, 24, 0, 43, 19, 0, 10, 23, 8, 11, 44, 0,
  24, 25, 38, 17, 0, 8, 27, 15, 0, 45, 50, 23, 18, 32, 15, 0, 7, 0, 22, 18, 45, 51, 21, 11, 26, 15, 0, 8, 36, 29, 21,
  43, 49, 18, 5, 0, 16, 0, 10, 41, 36, 22, 39, 46, 0, 0, 17, 18, 0, 13, 45, 41,
];

export interface ReadingHistory {
  /** Oldest first; the last is today. */
  bars: number[];
  heat: number[];
  /** Days in a row with pages, up to today (or yesterday, while today is still to come). */
  run: number;
  best: number;
  daysRead: number;
  /** A day, counted from the first day read in the twelve weeks. */
  average: number;
  /** Whether there is anything to draw. */
  any: boolean;
}

export function readingHistory(state: PlannerState, todayKey: string, demo: boolean): ReadingHistory {
  const logged = extrasOf(state).pagesRead;
  const made = demo ? demoDay(state) : null;
  const on = (built: number[], key: string) => {
    const at = made ? built.length - 1 - diffDays(key, made) : -1;
    return (logged[key] ?? 0) + (built[at] ?? 0);
  };
  const window = (built: number[], days: number) =>
    Array.from({ length: days }, (_, i) => on(built, addDays(todayKey, i - days + 1)));
  const heat = window(DEMO_HEAT, HEAT_DAYS);
  const bars = window(DEMO_BARS, BAR_DAYS);

  let day = on(DEMO_HEAT, todayKey) ? todayKey : addDays(todayKey, -1);
  let run = 0;
  while (on(DEMO_HEAT, day) > 0) {
    run += 1;
    day = addDays(day, -1);
  }

  const first = heat.findIndex((n) => n > 0);
  return {
    bars,
    heat,
    run,
    best: Math.max(...heat),
    daysRead: heat.filter((n) => n > 0).length,
    average: first < 0 ? 0 : Math.round(heat.reduce((s, n) => s + n, 0) / (HEAT_DAYS - first)),
    any: first >= 0 || bars.some((n) => n > 0),
  };
}
