/** Focus minutes per task, kept in data/extras. Pure. */
import { extrasOf } from "../planner-docs";
import type { PlannerState } from "../types";
import { findTask } from "./credit";

export { creditTaskFocus } from "./credit";

export interface TaskFocus {
  id: string;
  title: string;
  minutes: number;
}

/** The day's minutes by task, most first. A task that has since been deleted is still named as one. */
export function focusByTaskOn(state: PlannerState, dateKey: string): TaskFocus[] {
  return Object.entries(extrasOf(state).focusByTask[dateKey] ?? {})
    .map(([id, minutes]) => ({ id, minutes, title: findTask(state, id)?.title ?? "A removed task" }))
    .sort((a, b) => b.minutes - a.minutes || a.title.localeCompare(b.title));
}
