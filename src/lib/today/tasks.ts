/**
 * A task's note and steps, as changes for the store's `change`. Pure. A task
 * waiting for a later day is changed the same way.
 */
import type { PlannerState, TaskItem } from "../types";

type Step = NonNullable<TaskItem["subtasks"]>[number];

/* The same planner when the task is gone or nothing about it changed */
function onTask(state: PlannerState, taskId: string, next: (task: TaskItem) => TaskItem): PlannerState {
  for (const list of ["tasks", "laterTasks"] as const) {
    const old = state[list].find((t) => t.id === taskId);
    if (!old) continue;
    const task = next(old);
    return task === old ? state : { ...state, [list]: state[list].map((t) => (t.id === taskId ? task : t)) };
  }
  return state;
}

export function setTaskNote(state: PlannerState, taskId: string, note: string): PlannerState {
  return onTask(state, taskId, (task) => {
    if ((task.note ?? "") === note) return task;
    const { note: _old, ...rest } = task;
    void _old;
    return note ? { ...rest, note } : rest;
  });
}

const withSteps = (task: TaskItem, steps: Step[]): TaskItem => {
  const { subtasks: _old, ...rest } = task;
  void _old;
  return steps.length ? { ...rest, subtasks: steps } : rest;
};

export function addStep(state: PlannerState, taskId: string, id: string, text: string): PlannerState {
  const clean = text.trim();
  return onTask(state, taskId, (task) =>
    !clean || task.subtasks?.some((s) => s.id === id)
      ? task
      : withSteps(task, [...(task.subtasks ?? []), { id, text: clean, done: false }]),
  );
}

export interface RemovedStep {
  taskId: string;
  step: Step;
  at: number;
}

export function removeStep(
  state: PlannerState,
  taskId: string,
  stepId: string,
): { state: PlannerState; removed: RemovedStep } | null {
  const task = [...state.tasks, ...state.laterTasks].find((t) => t.id === taskId);
  const at = task?.subtasks?.findIndex((s) => s.id === stepId) ?? -1;
  if (!task?.subtasks || at < 0) return null;
  return {
    removed: { taskId, step: task.subtasks[at], at },
    state: onTask(state, taskId, (t) => withSteps(t, (t.subtasks ?? []).filter((s) => s.id !== stepId))),
  };
}

export function restoreStep(state: PlannerState, { taskId, step, at }: RemovedStep): PlannerState {
  return onTask(state, taskId, (task) => {
    if (task.subtasks?.some((s) => s.id === step.id)) return task;
    const steps = [...(task.subtasks ?? [])];
    steps.splice(Math.min(at, steps.length), 0, step);
    return withSteps(task, steps);
  });
}
