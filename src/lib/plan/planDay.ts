/** "Plan my day": open tasks into the free gaps of today. No React, no storage, no clock. */
import { CATEGORY_TONE } from "../items";
import { todaysEvents } from "../schedule";
import type { PlannerState, ScheduleBlock, TaskItem } from "../types";
import { blockIdFor, dayBlocks } from "./link";

export const PLAN_WINDOW = { from: 9 * 60, to: 21 * 60 };
const STEP = 15;
const UNREADABLE = 30;

const upTo = (min: number) => Math.ceil(min / STEP) * STEP;

/** "1h 30m" or "10m" as the minutes a block takes: whole quarter hours, never less than asked. */
export function planMinutes(duration: string) {
  const m = /^\s*(?:(\d+(?:\.\d+)?)\s*h(?:(?:ou)?rs?)?)?\s*(?:(\d+)\s*m(?:in(?:ute)?s?)?)?\s*$/i.exec(duration);
  const minutes = Number(m?.[1] ?? 0) * 60 + Number(m?.[2] ?? 0);
  return upTo(minutes > 0 ? minutes : UNREADABLE);
}

/** Open tasks for today that have no block: the starred first, then as listed. */
export function toPlan(state: PlannerState): TaskItem[] {
  const planned = new Set(state.blocks.map((b) => b.id));
  const open = state.tasks.filter(
    (t) => !t.done && !(t.date !== undefined && t.date > state.currentDate) && !planned.has(blockIdFor(t.id)),
  );
  return [...open.filter((t) => t.starred), ...open.filter((t) => !t.starred)];
}

/** What is taken today: every block shown, and every event with a time. */
export const busyToday = (state: PlannerState): ScheduleBlock[] => [
  ...dayBlocks(state),
  ...todaysEvents(state.calendarEvents, state.currentDate),
];

const blockFor = (task: TaskItem, startMin: number, durationMin: number): ScheduleBlock => {
  const category = task.category in CATEGORY_TONE ? (task.category as ScheduleBlock["category"]) : "Work";
  return {
    id: blockIdFor(task.id),
    title: task.title,
    startMin,
    durationMin,
    subtitle: "",
    tone: CATEGORY_TONE[category],
    category,
  };
};

/**
 * Each task in turn takes the earliest gap that holds all of it, from now (or the
 * start of the window) to its end. One that fits nowhere goes to `noRoom`.
 */
export function planDay({
  tasks,
  busy,
  nowMin,
  window = PLAN_WINDOW,
}: {
  tasks: TaskItem[];
  busy: Pick<ScheduleBlock, "id" | "startMin" | "durationMin">[];
  nowMin: number;
  window?: { from: number; to: number };
}): { placed: ScheduleBlock[]; noRoom: TaskItem[] } {
  const first = upTo(Math.max(window.from, nowMin));
  const taken = [...busy];
  const placed: ScheduleBlock[] = [];
  const noRoom: TaskItem[] = [];
  for (const task of tasks) {
    if (taken.some((b) => b.id === blockIdFor(task.id))) continue; // already on the day
    const length = planMinutes(task.duration);
    let at = first;
    for (const b of [...taken].sort((a, z) => a.startMin - z.startMin)) {
      if (b.startMin >= at + length) break;
      at = Math.max(at, upTo(b.startMin + b.durationMin));
    }
    if (at + length > window.to) {
      noRoom.push(task);
      continue;
    }
    const block = blockFor(task, at, length);
    placed.push(block);
    taken.push(block);
  }
  return { placed, noRoom };
}

/** What Undo needs: only the blocks this run added, on the day it added them. */
export interface PlanUndo {
  day: string;
  ids: string[];
}

export function applyPlan(state: PlannerState, placed: ScheduleBlock[]): { state: PlannerState; undo: PlanUndo } {
  const there = new Set(state.blocks.map((b) => b.id));
  const added = placed.filter((b) => !there.has(b.id));
  return {
    state: added.length ? { ...state, blocks: [...state.blocks, ...added] } : state,
    undo: { day: state.currentDate, ids: added.map((b) => b.id) },
  };
}

export function undoPlan(state: PlannerState, { day, ids }: PlanUndo): PlannerState {
  if (state.currentDate !== day || !state.blocks.some((b) => ids.includes(b.id))) return state;
  return { ...state, blocks: state.blocks.filter((b) => !ids.includes(b.id)) };
}
