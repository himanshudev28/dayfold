/**
 * Changes to calendar events, and their Undo, as pure functions for the store's
 * change(fn). Each one returns null when there is nothing to do, and an Undo
 * touches only what the change touched. No React, no storage.
 */
import { addDays, diffDays } from "../dates";
import { newEvents, WEEKS_AHEAD, type ImportedEvent } from "../ics";
import type { CalendarEvent, PlannerState } from "../types";

export interface Slot {
  date: string;
  /** Absent: all day. */
  time?: string;
}

const find = (state: PlannerState, id: string) => state.calendarEvents.find((e) => e.id === id);

const put = (state: PlannerState, id: string, edit: (e: CalendarEvent) => CalendarEvent): PlannerState => ({
  ...state,
  calendarEvents: state.calendarEvents.map((e) => (e.id === id ? edit(e) : e)),
});

function at(event: CalendarEvent, slot: Slot): CalendarEvent {
  const next: CalendarEvent = { ...event, date: slot.date, time: slot.time };
  if (!slot.time) delete next.time;
  return next;
}

const isAt = (e: CalendarEvent, slot: Slot) => e.date === slot.date && e.time === slot.time;

export function moveEvent(state: PlannerState, id: string, to: Slot): PlannerState | null {
  const event = find(state, id);
  return event && !isAt(event, to) ? put(state, id, (e) => at(e, to)) : null;
}

/** Back to where it was, unless it has been moved again since. */
export function undoMove(state: PlannerState, id: string, from: Slot, to: Slot): PlannerState | null {
  const event = find(state, id);
  return event && isAt(event, to) ? put(state, id, (e) => at(e, from)) : null;
}

/* ---------- Every week ---------- */

/*
 * The planner draws an event on its own date only (`weekly` is a label), so a
 * weekly one is written out, one event a week, as a calendar file's is.
 */
const copyId = (id: string, week: number) => `${id}-w${week}`;

/** The weekly events after this one that are the same in all but their date. */
export function laterInSeries(state: PlannerState, event: CalendarEvent): CalendarEvent[] {
  return state.calendarEvents.filter(
    (e) =>
      e.id !== event.id &&
      e.weekly &&
      e.title === event.title &&
      e.time === event.time &&
      e.category === event.category &&
      e.date > event.date &&
      diffDays(event.date, e.date) % 7 === 0,
  );
}

/** The copies that making this event weekly would add: none where the week already has it. */
function copiesOf(state: PlannerState, event: CalendarEvent): CalendarEvent[] {
  const weekly: CalendarEvent = { ...event, weekly: true };
  delete weekly.done;
  delete weekly.billId;
  const all = Array.from({ length: WEEKS_AHEAD }, (_, i) => ({
    ...weekly,
    id: copyId(event.id, i + 1),
    date: addDays(event.date, 7 * (i + 1)),
  }));
  const fresh = newEvents(all, state.calendarEvents) as CalendarEvent[];
  return fresh.filter((e) => !find(state, e.id));
}

export function startWeekly(state: PlannerState, id: string): { state: PlannerState; added: string[] } | null {
  const event = find(state, id);
  if (!event) return null;
  const copies = copiesOf(state, event);
  const marked = put(state, id, (e) => ({ ...e, weekly: true }));
  return {
    state: { ...marked, calendarEvents: [...marked.calendarEvents, ...copies] },
    added: copies.map((e) => e.id),
  };
}

export function undoStartWeekly(state: PlannerState, id: string, added: string[]): PlannerState | null {
  const gone = new Set(added);
  const next = { ...state, calendarEvents: state.calendarEvents.filter((e) => !gone.has(e.id)) };
  return put(next, id, (e) => {
    const once = { ...e };
    delete once.weekly;
    return once;
  });
}

/** This one stays, once; the weeks after it go. Earlier weeks are left as they are. */
export function stopWeekly(state: PlannerState, id: string): { state: PlannerState; removed: CalendarEvent[] } | null {
  const event = find(state, id);
  if (!event) return null;
  const removed = laterInSeries(state, event);
  const gone = new Set(removed.map((e) => e.id));
  const next = { ...state, calendarEvents: state.calendarEvents.filter((e) => !gone.has(e.id)) };
  return { state: undoStartWeekly(next, id, [])!, removed };
}

export function undoStopWeekly(state: PlannerState, id: string, removed: CalendarEvent[]): PlannerState | null {
  const back = removed.filter((e) => !find(state, e.id));
  const marked = put(state, id, (e) => ({ ...e, weekly: true }));
  return { ...marked, calendarEvents: [...marked.calendarEvents, ...back] };
}

/* ---------- Several at once: a calendar file, or a new weekly event ---------- */

/** The events with their ids; `prefix` is unique to this change. */
export const withIds = (events: ImportedEvent[], prefix: string): CalendarEvent[] =>
  events.map((e, i) => ({ ...e, id: `${prefix}-${i}` }));

/** Those not in the calendar yet. */
export function addEvents(state: PlannerState, events: CalendarEvent[]): PlannerState | null {
  const fresh = (newEvents(events, state.calendarEvents) as CalendarEvent[]).filter((e) => !find(state, e.id));
  return fresh.length ? { ...state, calendarEvents: [...state.calendarEvents, ...fresh] } : null;
}

export function removeEvents(state: PlannerState, ids: string[]): PlannerState | null {
  const gone = new Set(ids);
  const left = state.calendarEvents.filter((e) => !gone.has(e.id));
  return left.length === state.calendarEvents.length ? null : { ...state, calendarEvents: left };
}

/** A new event on this day and on the same weekday for the weeks ahead. */
export const weeklySeries = (first: ImportedEvent): ImportedEvent[] =>
  Array.from({ length: WEEKS_AHEAD + 1 }, (_, i) => ({ ...first, date: addDays(first.date, 7 * i), weekly: true }));

/* ---------- Needs a date ---------- */

export function scheduleTitle(state: PlannerState, title: string, date: string, id: string): PlannerState | null {
  if (!state.unscheduled.includes(title)) return null;
  return {
    ...state,
    unscheduled: state.unscheduled.filter((u) => u !== title),
    calendarEvents: [...state.calendarEvents, { id, date, title, category: "Work", tone: "blue", kind: "task" }],
  };
}

export function undoSchedule(state: PlannerState, title: string, id: string, index: number): PlannerState | null {
  if (!find(state, id)) return null;
  const unscheduled = [...state.unscheduled];
  if (!unscheduled.includes(title)) unscheduled.splice(Math.min(index, unscheduled.length), 0, title);
  return { ...state, unscheduled, calendarEvents: state.calendarEvents.filter((e) => e.id !== id) };
}
