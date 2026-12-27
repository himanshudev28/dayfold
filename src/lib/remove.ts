/** Deleting a task, a calendar event, a journal entry, a bill, a jar or a birthday, and putting it back. No React, no storage. */
import { rollBirthday } from "./day";
import type { BillItem, BirthdayItem, CalendarEvent, JournalEntry, PlannerState, SavingsJar, TaskItem } from "./types";

type Item = TaskItem | CalendarEvent | JournalEntry | BillItem | SavingsJar | BirthdayItem;
type List = "tasks" | "laterTasks" | "calendarEvents" | "journalEntries" | "bills" | "savingsJars" | "birthdays";

export interface RemovedItem {
  list: List;
  item: Item;
  at: number;
  /** The focus timer was set to this task. */
  timed: boolean;
  /** The Calendar's own entries for a bill or a birthday, which go with it. */
  events?: CalendarEvent[];
  /** The day a birthday was counted down from. */
  day?: string;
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

export function removeOwn(state: PlannerState, kind: "bill" | "jar" | "birthday", id: string) {
  if (kind === "jar") return take(state, "savingsJars", id);
  if (kind === "bill") {
    const bill = state.bills.find((b) => b.id === id);
    return bill ? takeWithEvents(state, "bills", id, (e) => mirrorsBill(e, bill)) : null;
  }
  const person = state.birthdays.find((b) => b.id === id);
  return person ? takeWithEvents(state, "birthdays", id, (e) => mirrorsBirthday(e, person)) : null;
}

/** Undo: the item goes back where it was, unless a sync has already brought it back. */
export function restoreItem(state: PlannerState, { list, item, at, timed, events = [], day }: RemovedItem): PlannerState {
  // A scheduled task may have been ticked elsewhere, which moves it to the other list
  const here: Item[] = list === "tasks" || list === "laterTasks" ? [...state.tasks, ...state.laterTasks] : state[list];
  if (here.some((x) => x.id === item.id)) return state;
  const items: Item[] = [...state[list]];
  const back = list === "birthdays" && day ? rollBirthday(item as BirthdayItem, day, state.currentDate) : item;
  items.splice(Math.min(at, items.length), 0, back);
  const { focusTimer } = state;
  const missing = events.filter((e) => !state.calendarEvents.some((x) => x.id === e.id));
  return {
    ...state,
    ...(missing.length && { calendarEvents: [...state.calendarEvents, ...missing] }),
    [list]: items,
    // Unless another task was picked meanwhile
    ...(timed && focusTimer.taskId === null && { focusTimer: { ...focusTimer, taskId: item.id } }),
  };
}
