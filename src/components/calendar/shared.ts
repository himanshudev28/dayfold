import { formatClock } from "@/lib/schedule";
import { formatMonth, formatWeekday, fromKey } from "@/lib/dates";
import type { CalendarEvent, ToneKey } from "@/lib/types";

export type Category = CalendarEvent["category"];

export const CATEGORIES: { key: Category; tone: ToneKey }[] = [
  { key: "Work", tone: "blue" },
  { key: "Me", tone: "violet" },
  { key: "Family", tone: "pink" },
  { key: "Health", tone: "green" },
  { key: "Money", tone: "sun" },
  { key: "Trips", tone: "coral" },
];

/** One shape for everything a date can hold: calendar events, today's tasks and today's blocks. */
export interface CalItem {
  key: string;
  id: string;
  /** "record" = from a past day, "marker" = worked out from a bill or birthday */
  source: "event" | "task" | "block" | "record" | "marker";
  title: string;
  category: Category;
  tone: ToneKey;
  startMin?: number; // undefined = all day
  durationMin: number;
  tickable: boolean; // bills and tasks get a checkbox
  done: boolean;
  meta: string;
  location?: string;
  link?: string;
  billId?: string;
}

export interface DayItem {
  date: string;
  item: CalItem;
}

export function describeDate(dateStr: string) {
  const day = fromKey(dateStr).getDate();
  const weekday = formatWeekday(dateStr);
  const month = formatMonth(dateStr);
  return { day, weekday, dayMonth: `${day} ${month}`, long: `${weekday} ${day} ${month}` };
}

/** What the add forms offer: every quarter hour from 06:00 to 23:00. */
const TIMES = Array.from({ length: 69 }, (_, i) => formatClock(6 * 60 + i * 15));
/** Keeps a time from outside that range (a slot on a grown grid) choosable. */
export const timeChoices = (time: string) =>
  ["All day", ...(time === "All day" || TIMES.includes(time) ? TIMES : [...TIMES, time].sort())];
