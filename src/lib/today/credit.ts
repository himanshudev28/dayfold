/**
 * Crediting focus minutes to a task. Pure, and apart from focus.ts so that day.ts
 * can import it: anything that reaches planner-docs also reaches seed, which
 * imports day.ts, and the circle fails while loading.
 */
import { addFocusMinutes } from "../extras";
import type { PlannerState } from "../types";

/** The task with this id: open, later, or finished on a day that has been put away. */
export const findTask = (state: PlannerState, id: string) =>
  [state.tasks, state.laterTasks, ...Object.values(state.days).map((d) => d.tasks)].flat().find((t) => t.id === id);

/**
 * Credits a finished session to the task it was for, on the day it ended. A
 * session with no task, or one whose task has gone, is counted in the day's
 * total only (creditFocus).
 */
export function creditTaskFocus(state: PlannerState, dateKey: string, taskId: string | null, minutes: number): PlannerState {
  if (!taskId || !(minutes > 0) || !findTask(state, taskId)) return state;
  const extras = addFocusMinutes(state.extras, dateKey, taskId, minutes);
  // A date that is not one leaves nothing to write
  return extras.lists.focusByTask && Object.keys(extras.lists.focusByTask).length ? { ...state, extras } : state;
}
