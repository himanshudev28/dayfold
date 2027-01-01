/**
 * What the buttons and gestures of "Your day" do to the planner. Every change has
 * an undo that is a patch: it touches only what the change touched, and only
 * where that is still as the change left it. No React, no storage, no clock.
 */
import { addDays } from "../dates";
import type { PlannerState, ScheduleBlock, TaskItem } from "../types";

const MIDNIGHT = 24 * 60;
const STEP = 15;

/**
 * The latest start a block of this length may be moved to: it ends by 24:00.
 * One that already starts later keeps its place, so a move never takes it back.
 */
export const latestStart = (durationMin: number, was = 0) =>
  Math.max(was, Math.floor((MIDNIGHT - durationMin) / STEP) * STEP, 0);

/** Where a block dropped or keyed to `startMin` really goes. */
export const clampStart = (startMin: number, durationMin: number, was?: number) =>
  Math.max(0, Math.min(startMin, latestStart(durationMin, was)));

/**
 * Where an arrow key takes a block: Left and Right a quarter hour, across the
 * row edges; Up and Down one row. Null for another key, or a block that cannot go.
 */
export function keyStart(
  { startMin, durationMin }: Pick<ScheduleBlock, "startMin" | "durationMin">,
  key: string,
  rowMin: number,
): number | null {
  const by = { ArrowLeft: -STEP, ArrowRight: STEP, ArrowUp: -rowMin, ArrowDown: rowMin }[key];
  if (by === undefined) return null;
  const to = clampStart(startMin + by, durationMin, by > 0 ? startMin : undefined);
  return (by > 0 ? to > startMin : to < startMin) ? to : null;
}

export interface MoveUndo {
  day: string;
  id: string;
  from: number;
  to: number;
}

const setStart = (state: PlannerState, id: string, startMin: number): PlannerState => ({
  ...state,
  blocks: state.blocks.map((b) => (b.id === id ? { ...b, startMin } : b)),
});

export function moveBlockTo(
  state: PlannerState,
  id: string,
  startMin: number,
): { state: PlannerState; undo: MoveUndo } | null {
  const block = state.blocks.find((b) => b.id === id);
  if (!block) return null;
  const to = clampStart(startMin, block.durationMin, startMin > block.startMin ? block.startMin : undefined);
  if (to === block.startMin) return null;
  return {
    state: setStart(state, id, to),
    undo: { day: state.currentDate, id, from: block.startMin, to },
  };
}

export function undoMove(state: PlannerState, { day, id, from, to }: MoveUndo): PlannerState {
  const there = state.currentDate === day && state.blocks.some((b) => b.id === id && b.startMin === to);
  return there ? setStart(state, id, from) : state;
}

export interface Postponed {
  /** The day they were moved from; Undo works only while it is still today. */
  day: string;
  tasks: { id: string; at: number; date?: string }[];
}

/** "Move to tomorrow": these tasks leave today's list for the later ones. */
export function moveToTomorrow(state: PlannerState, ids: readonly string[]): { state: PlannerState; undo: Postponed } {
  const tomorrow = addDays(state.currentDate, 1);
  const going = state.tasks.filter((t) => ids.includes(t.id) && !t.done);
  const undo: Postponed = {
    day: state.currentDate,
    tasks: going.map((t) => ({ id: t.id, at: state.tasks.indexOf(t), ...(t.date !== undefined && { date: t.date }) })),
  };
  if (!going.length) return { state, undo };
  const laterTasks = [...state.laterTasks, ...going.map((t) => ({ ...t, date: tomorrow }))].sort((a, z) =>
    (a.date ?? "").localeCompare(z.date ?? ""),
  );
  return { state: { ...state, tasks: state.tasks.filter((t) => !going.includes(t)), laterTasks }, undo };
}

export function undoTomorrow(state: PlannerState, { day, tasks }: Postponed): PlannerState {
  if (state.currentDate !== day) return state;
  const tomorrow = addDays(day, 1);
  let today: TaskItem[] = state.tasks;
  let later = state.laterTasks;
  for (const was of tasks) {
    const now = later.find((t) => t.id === was.id && t.date === tomorrow);
    if (!now || today.some((t) => t.id === was.id)) continue;
    const back: TaskItem = { ...now, date: was.date };
    if (was.date === undefined) delete back.date;
    later = later.filter((t) => t !== now);
    today = [...today.slice(0, was.at), back, ...today.slice(was.at)];
  }
  return today === state.tasks ? state : { ...state, tasks: today, laterTasks: later };
}

/**
 * The starts "Place at..." offers: the first gap that holds the whole length, then
 * every later hour that does, from `fromMin` to midnight.
 */
export function freeStarts(
  busy: Pick<ScheduleBlock, "startMin" | "durationMin">[],
  durationMin: number,
  fromMin: number,
): number[] {
  const fits = (at: number) =>
    at + durationMin <= MIDNIGHT && !busy.some((b) => b.startMin < at + durationMin && at < b.startMin + b.durationMin);
  const first = Math.max(0, Math.ceil(fromMin / STEP) * STEP);
  const starts: number[] = [];
  for (let at = first; at < MIDNIGHT; at += STEP) {
    if ((!starts.length || at % 60 === 0) && fits(at)) starts.push(at);
  }
  return starts;
}
