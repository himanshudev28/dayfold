/** Focus minutes per task, kept in data/extras. Pure. */
import { extrasOf } from "../planner-docs";
import type { PlannerState } from "../types";

export { creditTaskFocus } from "./credit";

export interface TaskFocus {
  id: string;
  title: string;
  minutes: number;
}

/** The day's minutes by task, most first. A task that has since been deleted is still named as one. */
export function focusByTaskOn(state: PlannerState, dateKey: string): TaskFocus[] {
  const record = state.days[dateKey];
  const known = [...state.tasks, ...state.laterTasks, ...(record?.tasks ?? [])];
  return Object.entries(extrasOf(state).focusByTask[dateKey] ?? {})
    .map(([id, minutes]) => ({ id, minutes, title: known.find((t) => t.id === id)?.title ?? "A removed task" }))
    .sort((a, b) => b.minutes - a.minutes || a.title.localeCompare(b.title));
}
