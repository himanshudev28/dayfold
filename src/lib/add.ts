/**
 * Adding a task, event, expense, note, goal or pages read, as one change to the
 * planner. The caller makes the ids and reads the clock. No React, no storage.
 */
import { splitByDate } from "./day";
import { CATEGORY_TONE } from "./items";
import type { CalendarEvent, ExpenseItem, QuickNote, PlannerState } from "./types";

/** The length of a task that was not given one. */
export const DEFAULT_TASK_LENGTH = "30m";

/**
 * A task for a later day waits in `laterTasks` until then. One for today is
 * dated too, so that a look back can tell it was on the list and not finished.
 */
export function addTask(
  state: PlannerState,
  {
    id,
    title,
    category = "Work",
    duration = DEFAULT_TASK_LENGTH,
    date,
  }: { id: string; title: string; category?: string; duration?: string; date?: string },
): PlannerState {
  const clean = title.trim();
  if (!clean) return state;
  const task = { id, title: clean, category, duration, done: false, starred: false };
  const today = state.currentDate;
  return date !== undefined && date > today
    ? { ...state, laterTasks: splitByDate([...state.laterTasks, { ...task, date }], today).later }
    : { ...state, tasks: [...state.tasks, { ...task, date: today }] };
}

export function addEvent(
  state: PlannerState,
  {
    id,
    title,
    date,
    category,
    kind,
    time,
    durationMin,
  }: Pick<CalendarEvent, "id" | "title" | "date" | "category" | "time" | "durationMin"> & { kind: "event" | "task" },
): PlannerState {
  const event: CalendarEvent = {
    id,
    date,
    title,
    category,
    tone: CATEGORY_TONE[category],
    kind,
    ...(time ? { time } : {}),
    // An hour is what an event without a length takes
    ...(time && durationMin && durationMin !== 60 ? { durationMin } : {}),
  };
  return { ...state, calendarEvents: [...state.calendarEvents, event] };
}

/** The newest receipt comes first. */
export function addExpense(state: PlannerState, { id, label, amount, category, time }: ExpenseItem): PlannerState {
  const clean = label.trim();
  if (!clean || !(amount > 0)) return state;
  return { ...state, expenses: [{ id, label: clean, amount, category, time }, ...state.expenses] };
}

export function addNote(state: PlannerState, { id, text, time }: QuickNote): PlannerState {
  const clean = text.trim();
  return clean ? { ...state, notes: [...state.notes, { id, time, text: clean }] } : state;
}

/** The new goal is the one selected. */
export function addGoal(
  state: PlannerState,
  { id, milestoneId, title, tagline }: { id: string; milestoneId: string; title: string; tagline: string },
): PlannerState {
  return {
    ...state,
    selectedGoalId: id,
    goals: [
      ...state.goals,
      {
        id,
        shortTitle: title.slice(0, 14),
        title,
        tagline: tagline || "One step at a time",
        tone: "blue",
        milestones: [{ id: milestoneId, text: "First small milestone", done: false }],
      },
    ],
  };
}

/** Sets where a book is open, never outside its pages. */
export const setBookPage = (state: PlannerState, bookId: string, page: number): PlannerState => ({
  ...state,
  books: state.books.map((b) => (b.id === bookId ? { ...b, currentPage: Math.max(0, Math.min(b.pages, page)) } : b)),
});

/** Pages read in the book being read; with none, nothing changes. */
export function addPages(state: PlannerState, pages: number): PlannerState {
  const book = state.books.find((b) => b.status === "reading");
  return book ? setBookPage(state, book.id, book.currentPage + pages) : state;
}
