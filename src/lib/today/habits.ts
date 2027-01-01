/**
 * The person's own habits: add, change, delete and Undo. Pure, for the store's
 * `change`. Ids come from the caller, so that a change made again keeps them.
 */
import { diffDays, weekdayIndex, addDays } from "../dates";
import type { HabitItem, PlannerState, ToneKey } from "../types";

export type HabitIcon = HabitItem["icon"];

/** The icons and colours a habit can have. The icons are the ones a saved planner may hold. */
export const HABIT_ICONS: { id: HabitIcon; label: string }[] = [
  { id: "water", label: "Water" },
  { id: "read", label: "Book" },
  { id: "move", label: "Walk" },
  { id: "breathe", label: "Breath" },
  { id: "journal", label: "Plus" },
  { id: "sleep", label: "Sleep" },
];
export const HABIT_TONES: { id: ToneKey; label: string }[] = [
  { id: "sky", label: "Sky" },
  { id: "blue", label: "Blue" },
  { id: "violet", label: "Violet" },
  { id: "pink", label: "Pink" },
  { id: "coral", label: "Coral" },
  { id: "sun", label: "Sun" },
  { id: "green", label: "Green" },
];

export interface HabitDraft {
  name: string;
  target: string;
  icon: HabitIcon;
  tone: ToneKey;
}

/* The ids are fixed, so that two devices which both take these add each one once */
export const COMMON_HABITS: (HabitDraft & { id: string })[] = [
  { id: "habit-water", name: "Water", target: "8 glasses", icon: "water", tone: "sky" },
  { id: "habit-read", name: "Read", target: "20 pages", icon: "read", tone: "violet" },
  { id: "habit-move", name: "Move", target: "30 minutes", icon: "move", tone: "coral" },
  { id: "habit-breathe", name: "Breathe", target: "5 minutes", icon: "breathe", tone: "green" },
  { id: "habit-journal", name: "Journal", target: "A few lines", icon: "journal", tone: "sun" },
  { id: "habit-sleep", name: "Sleep on time", target: "In bed by 11", icon: "sleep", tone: "blue" },
];

const fresh = (id: string, d: HabitDraft): HabitItem => ({
  id,
  name: d.name.trim(),
  target: d.target.trim(),
  icon: d.icon,
  tone: d.tone,
  streak: 0,
  days: Array(7).fill(false),
  doneToday: false,
  isNew: true,
});

/** A habit with no name, or an id already there, adds nothing. */
export function addHabit(state: PlannerState, id: string, draft: HabitDraft): PlannerState {
  if (!draft.name.trim() || state.habits.some((h) => h.id === id)) return state;
  return { ...state, habits: [...state.habits, fresh(id, draft)] };
}

export const addCommonHabits = (state: PlannerState): PlannerState =>
  COMMON_HABITS.reduce((s, { id, ...draft }) => addHabit(s, id, draft), state);

/** Changes how a habit reads and looks; its ticks and streak stay. A blank name changes nothing. */
export function editHabit(state: PlannerState, id: string, draft: HabitDraft): PlannerState {
  const name = draft.name.trim();
  const old = state.habits.find((h) => h.id === id);
  if (!old || !name) return state;
  const next = { ...old, name, target: draft.target.trim(), icon: draft.icon, tone: draft.tone };
  if (next.name === old.name && next.target === old.target && next.icon === old.icon && next.tone === old.tone) return state;
  return { ...state, habits: state.habits.map((h) => (h.id === id ? next : h)) };
}

export interface RemovedHabit {
  habit: HabitItem;
  at: number;
  /** The day it was removed, which its week of ticks belongs to. */
  day: string;
}

/** Past days keep their record of it, so Undo or the same habit taken again finds its history. */
export function removeHabit(state: PlannerState, id: string): { state: PlannerState; removed: RemovedHabit } | null {
  const at = state.habits.findIndex((h) => h.id === id);
  if (at < 0) return null;
  return {
    state: { ...state, habits: state.habits.filter((h) => h.id !== id) },
    removed: { habit: state.habits[at], at, day: state.currentDate },
  };
}

/** Undo: back where it was, unless it is there again already. */
export function restoreHabit(state: PlannerState, { habit, at, day }: RemovedHabit): PlannerState {
  if (state.habits.some((h) => h.id === habit.id)) return state;
  const gap = diffDays(day, state.currentDate);
  // After midnight yesterday's tick is not today's, and a new week starts unticked
  const sameWeek = addDays(day, -weekdayIndex(day)) === addDays(state.currentDate, -weekdayIndex(state.currentDate));
  const back = gap
    ? { ...habit, doneToday: false, ...(!sameWeek && { days: Array<boolean>(7).fill(false) }) }
    : habit;
  const habits = [...state.habits];
  habits.splice(Math.min(at, habits.length), 0, back);
  return { ...state, habits };
}
