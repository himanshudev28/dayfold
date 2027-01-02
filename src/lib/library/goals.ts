/** The reading goals: books this year and pages a day. Pure. */
import { extrasOf, setExtra } from "../planner-docs";
import type { PlannerState } from "../types";

/* The demo's own, until someone sets another */
export const DEMO_BOOKS_GOAL = 24;
export const DEMO_PAGES_GOAL = 28;
export const MAX_GOAL = 999;

export interface Goals {
  books: number | null;
  pages: number | null;
}

export function goalsOf(state: PlannerState, demo: boolean): Goals {
  const { booksGoal, pagesGoal } = extrasOf(state);
  return {
    books: booksGoal ?? (demo ? DEMO_BOOKS_GOAL : null),
    pages: pagesGoal ?? (demo ? DEMO_PAGES_GOAL : null),
  };
}

/** What a typed goal means: a whole number from 1 to 999, or null for none. */
export function parseGoal(text: string): number | null {
  const n = Math.round(Number(text.trim()));
  return Number.isFinite(n) && n >= 1 ? Math.min(MAX_GOAL, n) : null;
}

/** Saves only what differs from the goals on screen, so the demo's defaults are not written down. */
export function setGoals(state: PlannerState, demo: boolean, next: Goals): PlannerState {
  const now = goalsOf(state, demo);
  let out = state;
  if (next.books !== now.books) out = setExtra(out, "booksGoal", next.books);
  if (next.pages !== now.pages) out = setExtra(out, "pagesGoal", next.pages);
  return out;
}
