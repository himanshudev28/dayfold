import { daysInMonth, diffDays, fromKey, monthKey, toKey } from "@/lib/dates";
import { BillItem } from "@/lib/types";

type Bill = Pick<BillItem, "dueDay" | "paid" | "paidMonth" | "since">;

/** The month `n` months after `month`, both "YYYY-MM". */
export const addMonths = (month: string, n: number) => {
  const first = fromKey(`${month}-01`);
  first.setMonth(first.getMonth() + n);
  return monthKey(toKey(first));
};

/** The day a monthly bill falls due in `month` ("YYYY-MM"). */
export function dueIn(bill: Pick<BillItem, "dueDay">, month: string) {
  const day = Math.min(Math.max(bill.dueDay, 1), daysInMonth(`${month}-01`));
  return `${month}-${String(day).padStart(2, "0")}`;
}

/**
 * The last month a bill is paid for, or "". A payment carries the month it was
 * made in; made before the first tracked due day, it was for the month after.
 */
export function paidUpTo(bill: Bill, todayKey: string) {
  const saved = bill.paidMonth ?? "";
  const made = bill.paid && saved < monthKey(todayKey) ? monthKey(todayKey) : saved;
  return made && dueIn(bill, made) < (bill.since ?? "") ? addMonths(made, 1) : made;
}

/**
 * The date a monthly bill is next due and how far off it is. An unpaid bill
 * whose day has passed is overdue (negative days), past the end of the month
 * too, until its next one falls due.
 */
export function billDue(bill: Bill, todayKey: string) {
  const month = monthKey(todayKey);
  const paid = paidUpTo(bill, todayKey);
  // Without a first day there is no telling whether last month's was ever owed
  const since = bill.since ?? `${month}-01`;
  const from = dueIn(bill, month) > todayKey ? -1 : 0;
  const dates = [from, from + 1, from + 2].map((n) => dueIn(bill, addMonths(month, n)));
  const date = dates.find((d) => d >= since && monthKey(d) > paid) ?? dates[2];
  const days = diffDays(todayKey, date);
  const label =
    days < 0
      ? `Overdue by ${-days} ${days === -1 ? "day" : "days"}`
      : days === 0
        ? "Due today"
        : days === 1
          ? "Due tomorrow"
          : `Due in ${days} days`;
  return { date, days, label };
}
