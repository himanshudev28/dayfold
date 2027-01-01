/**
 * A planned block and its task are one thing. The link is carried in the block's
 * id, `plan-<taskId>`, which an older window keeps where it would erase a new
 * field. Done and title come from the task, so `block.done` on a planned block is
 * never read or written. No React, no storage.
 */
import { removeTask, restoreItem, type RemovedItem } from "../remove";
import type { PlannerState, ScheduleBlock, TaskItem } from "../types";

const PREFIX = "plan-";
export const blockIdFor = (taskId: string) => PREFIX + taskId;
export const taskIdOf = (blockId: string) => (blockId.startsWith(PREFIX) ? blockId.slice(PREFIX.length) : null);

/** Every task the planner still knows, by id. A current one wins over a finished record of it. */
function knownTasks(state: PlannerState) {
  const found = new Map<string, TaskItem>();
  const older = Object.keys(state.days).sort().reverse().map((day) => state.days[day].tasks);
  for (const list of [state.tasks, state.laterTasks, ...older]) {
    for (const t of list) if (!found.has(t.id)) found.set(t.id, t);
  }
  return found;
}

/**
 * The blocks of one day, as every screen should show them; today's unless another
 * is named. Today hides a planned block whose task is gone or has moved to a
 * later day (it stays stored). A past day shows every block as it was saved, done
 * only if its task was finished that day.
 */
export function dayBlocks(state: PlannerState, day: string = state.currentDate): ScheduleBlock[] {
  if (day !== state.currentDate) {
    const record = state.days[day];
    if (!record) return [];
    const finished = new Set(record.tasks.filter((t) => t.done).map((t) => t.id));
    return record.blocks.map((b) => {
      const taskId = taskIdOf(b.id);
      return taskId === null ? b : { ...b, done: finished.has(taskId) };
    });
  }
  const tasks = knownTasks(state);
  return state.blocks.flatMap((b) => {
    const taskId = taskIdOf(b.id);
    if (taskId === null) return [b];
    const task = tasks.get(taskId);
    // One ticked early keeps its later date, and was finished today
    if (!task || (!task.done && task.date !== undefined && task.date > state.currentDate)) return [];
    return [{ ...b, title: task.title, done: task.done }];
  });
}

/**
 * Renames the task and today's block for it in one change. A past day keeps the
 * title it was saved with. The same object when there is nothing to rename.
 * It trims and refuses an empty title, so call it when a field is saved (blur),
 * from a local draft, not on each keystroke.
 */
export function renameLinked(state: PlannerState, taskId: string, title: string): PlannerState {
  const clean = title.trim();
  const id = blockIdFor(taskId);
  const has = (t: TaskItem) => t.id === taskId;
  if (!clean || !(state.tasks.some(has) || state.laterTasks.some(has))) return state;
  const rename = (list: TaskItem[]) => list.map((t) => (has(t) ? { ...t, title: clean } : t));
  return {
    ...state,
    tasks: rename(state.tasks),
    laterTasks: rename(state.laterTasks),
    blocks: state.blocks.map((b) => (b.id === id ? { ...b, title: clean } : b)),
  };
}

export interface RemovedBlock {
  block: ScheduleBlock;
  at: number;
  /** The day it was on; it goes back only to that day. */
  day: string;
}

/** Takes one block off today. Its task, if it has one, stays and is to plan again. */
export function removeBlock(state: PlannerState, blockId: string): { state: PlannerState; removed: RemovedBlock } | null {
  const at = state.blocks.findIndex((b) => b.id === blockId);
  if (at < 0) return null;
  return {
    state: { ...state, blocks: state.blocks.filter((b) => b.id !== blockId) },
    removed: { block: state.blocks[at], at, day: state.currentDate },
  };
}

export function restoreBlock(state: PlannerState, { block, at, day }: RemovedBlock): PlannerState {
  if (state.currentDate !== day || state.blocks.some((b) => b.id === block.id)) return state;
  const blocks = [...state.blocks];
  blocks.splice(Math.min(at, blocks.length), 0, block);
  return { ...state, blocks };
}

export interface RemovedLinked {
  task: RemovedItem;
  block?: RemovedBlock;
}

/** Deletes a task and today's block for it in one change. */
export function deleteLinked(state: PlannerState, taskId: string): { state: PlannerState; removed: RemovedLinked } | null {
  const task = removeTask(state, taskId);
  if (!task) return null;
  const block = removeBlock(task.state, blockIdFor(taskId));
  return {
    state: block ? block.state : task.state,
    removed: { task: task.removed, ...(block && { block: block.removed }) },
  };
}

/** Undo of `deleteLinked`: both come back; after midnight only the task does. */
export function restoreLinked(state: PlannerState, { task, block }: RemovedLinked): PlannerState {
  const next = restoreItem(state, task);
  return block ? restoreBlock(next, block) : next;
}
