/** Deleting a task, a calendar event or a journal entry, and putting it back. No React, no storage. */
import type { CalendarEvent, JournalEntry, PlannerState, TaskItem } from "./types";

type Item = TaskItem | CalendarEvent | JournalEntry;
type List = "tasks" | "laterTasks" | "calendarEvents" | "journalEntries";

export interface RemovedItem {
  list: List;
  item: Item;
  at: number;
  /** The focus timer was set to this task. */
  timed: boolean;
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

/** Undo: the item goes back where it was, unless a sync has already brought it back. */
export function restoreItem(state: PlannerState, { list, item, at, timed }: RemovedItem): PlannerState {
  // A scheduled task may have been ticked elsewhere, which moves it to the other list
  const here: Item[] = list === "tasks" || list === "laterTasks" ? [...state.tasks, ...state.laterTasks] : state[list];
  if (here.some((x) => x.id === item.id)) return state;
  const items: Item[] = [...state[list]];
  items.splice(Math.min(at, items.length), 0, item);
  const { focusTimer } = state;
  return {
    ...state,
    [list]: items,
    // Unless another task was picked meanwhile
    ...(timed && focusTimer.taskId === null && { focusTimer: { ...focusTimer, taskId: item.id } }),
  };
}
