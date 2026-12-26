/**
 * Calendar-day helpers. A day is always a local "YYYY-MM-DD" key, never a
 * timestamp, so records do not move when the timezone or DST changes.
 */
export type DateKey = string;

const pad = (n: number) => String(n).padStart(2, "0");

export const WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export function toKey(d: Date): DateKey {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local midnight for a key. */
export function fromKey(key: DateKey): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function isDateKey(value: unknown): value is DateKey {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    toKey(fromKey(value)) === value
  );
}

export function addDays(key: DateKey, days: number): DateKey {
  const [y, m, d] = key.split("-").map(Number);
  return toKey(new Date(y, m - 1, d + days));
}

/** Whole days from `from` to `to`; negative when `to` is earlier. DST-safe. */
export function diffDays(from: DateKey, to: DateKey): number {
  const utc = (k: DateKey) => {
    const [y, m, d] = k.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((utc(to) - utc(from)) / 86_400_000);
}

/** 0 = Monday … 6 = Sunday, matching HabitItem.days and gardenFlowers. */
export function weekdayIndex(key: DateKey): number {
  return (fromKey(key).getDay() + 6) % 7;
}

/** Monday of the week containing `key`. */
export function weekStart(key: DateKey): DateKey {
  return addDays(key, -weekdayIndex(key));
}

/** The seven keys Mon–Sun of the week containing `key`. */
export function weekKeys(key: DateKey): DateKey[] {
  const start = weekStart(key);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** "2026-12" */
export function monthKey(key: DateKey): string {
  return key.slice(0, 7);
}

export function daysInMonth(key: DateKey): number {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m, 0).getDate();
}

const fmt = (key: DateKey, options: Intl.DateTimeFormatOptions) =>
  fromKey(key).toLocaleDateString("en-GB", options);

/** "26 Dec" */
/** "09:54 am". Written by hand: the built-in one differs by region, and the server has its own. */
export function formatTimeOfDay(d: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(d.getHours() % 12 || 12)}:${two(d.getMinutes())} ${d.getHours() < 12 ? "am" : "pm"}`;
}

export const formatDayMonth = (key: DateKey) => fmt(key, { day: "numeric", month: "short" });
/** "Saturday" */
export const formatWeekday = (key: DateKey) => fmt(key, { weekday: "long" });
/** "December" */
export const formatMonth = (key: DateKey) => fmt(key, { month: "long" });
