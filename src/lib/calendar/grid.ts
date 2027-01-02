/** The days a month or week grid draws, from whichever day the person's week starts on. */
import { addDays, daysInMonth, fromKey, monthKey } from "../dates";

/** 0 = Sunday, 1 = Monday, 6 = Saturday. */
export type FirstDay = 0 | 1 | 6;

const offset = (date: string, first: FirstDay) => (fromKey(date).getDay() - first + 7) % 7;

export const gridWeek = (date: string, first: FirstDay = 1) => {
  const start = addDays(date, -offset(date, first));
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
};

/** As many whole weeks as the month touches: four, five or six. */
export function gridMonth(date: string, first: FirstDay = 1) {
  const day1 = `${monthKey(date)}-01`;
  const before = offset(day1, first);
  const length = Math.ceil((before + daysInMonth(day1)) / 7) * 7;
  return Array.from({ length }, (_, i) => addDays(day1, i - before));
}
