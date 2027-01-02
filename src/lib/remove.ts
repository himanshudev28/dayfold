/** Deleting an item of any of these lists, and putting it back. No React, no storage. */
import { diffDays } from "./dates";
import { rollBirthday } from "./day";
import type {
  BillItem, BirthdayItem, CalendarEvent, ContactBubble, FamilyMember, GoalExtras, GoalItem, JournalEntry, PlannerState, PlantItem, SavingsJar, TaskItem, WorkoutExercise,
} from "./types";

type Item =
  | TaskItem | CalendarEvent | JournalEntry | BillItem | SavingsJar | BirthdayItem | FamilyMember | ContactBubble | PlantItem | GoalItem
  | WorkoutExercise;
type List =
  | "tasks" | "laterTasks" | "calendarEvents" | "journalEntries" | "bills" | "savingsJars" | "birthdays"
  | "family" | "contacts" | "plants" | "goals" | "exercises";

export interface RemovedItem {
  list: List;
  item: Item;
  at: number;
  /** The focus timer was set to this task. */
  timed: boolean;
  /** The Calendar's own entries for a bill or a birthday, which go with it. */
  events?: CalendarEvent[];
  /** The day a birthday, a call or a watering was counted from. */
  day?: string;
  /** What else was kept for a goal. */
  extras?: Partial<GoalExtras>;
}

/** Bills and birthdays are only mirrored in the calendar: their day would mark them again at once. */
export const canDeleteEvent = (e: CalendarEvent) => !e.billId && e.kind !== "bill" && e.kind !== "birthday";

function take(state: PlannerState, list: List, id: string): { state: PlannerState; removed: RemovedItem } | null {
  const items: Item[] = state[list];
  const at = items.findIndex((x) => x.id === id);
  if (at < 0) return null;
  const timed = state.focusTimer.taskId === id;
  return {
    removed: { list, item: items[at], at, timed },
    state: {
      ...state,
      [list]: items.filter((x) => x.id !== id),
      ...(timed && { focusTimer: { ...state.focusTimer, taskId: null } }),
    },
  };
}

export const removeTask = (state: PlannerState, id: string) => take(state, "tasks", id) ?? take(state, "laterTasks", id);

export const removeEvent = (state: PlannerState, id: string) =>
  state.calendarEvents.some((e) => e.id === id && canDeleteEvent(e)) ? take(state, "calendarEvents", id) : null;

export const removeEntry = (state: PlannerState, id: string) => take(state, "journalEntries", id);

/** The Calendar's entry for one month of this bill. The demo's older ones are known only by their title. */
export const mirrorsBill = (e: CalendarEvent, b: BillItem) =>
  e.billId === b.id || (e.kind === "bill" && !e.billId && e.title.startsWith(`${b.name} · `));
export const mirrorsBirthday = (e: CalendarEvent, b: BirthdayItem) =>
  e.kind === "birthday" && e.title.startsWith(`${b.name}'s birthday`);

function takeWithEvents(state: PlannerState, list: "bills" | "birthdays", id: string, mirrors: (e: CalendarEvent) => boolean) {
  const result = take(state, list, id);
  if (!result) return null;
  return {
    state: { ...result.state, calendarEvents: state.calendarEvents.filter((e) => !mirrors(e)) },
    removed: { ...result.removed, events: state.calendarEvents.filter(mirrors), day: state.currentDate },
  };
}

export type OwnKind = "bill" | "jar" | "birthday" | "member" | "contact" | "plant" | "goal" | "exercise";

/** The first in the family is whose planner this is. */
export const canDeleteMember = (state: PlannerState, id: string) => state.family[0]?.id !== id;

export function removeOwn(state: PlannerState, kind: OwnKind, id: string): { state: PlannerState; removed: RemovedItem } | null {
  if (kind === "jar") return take(state, "savingsJars", id);
  // Today's ticks are part of the exercise, so Undo brings them back with it
  if (kind === "exercise") return take(state, "exercises", id);
  if (kind === "member") return canDeleteMember(state, id) ? take(state, "family", id) : null;
  if (kind === "contact" || kind === "plant") {
    const result = take(state, kind === "contact" ? "contacts" : "plants", id);
    return result && { ...result, removed: { ...result.removed, day: state.currentDate } };
  }
  if (kind === "goal") {
    const result = take(state, "goals", id);
    if (!result) return null;
    const { [id]: extras, ...goalExtras } = state.goalExtras;
    return { state: { ...result.state, goalExtras }, removed: { ...result.removed, extras } };
  }
  if (kind === "bill") {
    const bill = state.bills.find((b) => b.id === id);
    return bill ? takeWithEvents(state, "bills", id, (e) => mirrorsBill(e, bill)) : null;
  }
  const person = state.birthdays.find((b) => b.id === id);
  return person ? takeWithEvents(state, "birthdays", id, (e) => mirrorsBirthday(e, person)) : null;
}

/** Undo: the item goes back where it was, unless a sync has already brought it back. */
export function restoreItem(state: PlannerState, { list, item, at, timed, events = [], day, extras }: RemovedItem): PlannerState {
  // A scheduled task may have been ticked elsewhere, which moves it to the other list
  const here: Item[] = list === "tasks" || list === "laterTasks" ? [...state.tasks, ...state.laterTasks] : state[list];
  if (here.some((x) => x.id === item.id)) return state;
  const items: Item[] = [...state[list]];
  const gap = day ? diffDays(day, state.currentDate) : 0;
  const back =
    list === "birthdays" && day ? rollBirthday(item as BirthdayItem, day, state.currentDate)
    : list === "contacts" ? { ...(item as ContactBubble), daysSince: (item as ContactBubble).daysSince + gap }
    : list === "plants" ? { ...(item as PlantItem), daysUntilWater: (item as PlantItem).daysUntilWater - gap }
    : item;
  items.splice(Math.min(at, items.length), 0, back);
  const { focusTimer } = state;
  const missing = events.filter((e) => !state.calendarEvents.some((x) => x.id === e.id));
  return {
    ...state,
    ...(missing.length && { calendarEvents: [...state.calendarEvents, ...missing] }),
    [list]: items,
    ...(extras && { goalExtras: { ...state.goalExtras, [item.id]: extras } }),
    // Unless another task was picked meanwhile
    ...(timed && focusTimer.taskId === null && { focusTimer: { ...focusTimer, taskId: item.id } }),
  };
}
