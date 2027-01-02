/**
 * A day someone asked the Calendar to open, for example from the command palette. It is held in memory
 * only: nothing is saved or synced. The Calendar takes it when it opens, or hears of it while open.
 */
let requested: string | null = null;
const listeners = new Set<() => void>();

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** Ask for a day ("YYYY-MM-DD"). A value of any other shape is ignored. */
export function requestDay(dateKey: string): void {
  if (!DAY_KEY.test(dateKey)) return;
  requested = dateKey;
  for (const heard of [...listeners]) heard();
}

/** The day asked for, once: a second call returns null. */
export function takeRequestedDay(): string | null {
  const day = requested;
  requested = null;
  return day;
}

/** Hear of a new request; returns the function that stops listening. */
export function onDayRequested(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
