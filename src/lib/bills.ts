/**
 * When a monthly bill is due, which months it is paid for, and what a payment
 * changes. Every screen, pop-up and alert asks here, so they all say the same.
 */
import { daysInMonth, diffDays, fromKey, monthKey, toKey } from "./dates";
import type { BillItem } from "./types";

declare module "./types" {
  interface BillItem {
    /** `paidMonth` before the last payment, kept only when months had been missed, for taking that payment back. */
    paidBefore?: string;
  }
}

type Bill = Pick<BillItem, "dueDay" | "paid" | "paidMonth" | "paidBefore" | "since">;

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
 * The last month a bill is paid for, or "". Versions before this one saved the
 * month a payment was made in: made before the first tracked due day, it was
 * for the month after.
 */
export function paidUpTo(bill: Bill, todayKey: string) {
  const saved = bill.paidMonth ?? "";
  const paid = bill.paid && saved < monthKey(todayKey) ? monthKey(todayKey) : saved;
  const early = bill.since && paid === monthKey(bill.since) && dueIn(bill, paid) < bill.since;
  return early ? addMonths(paid, 1) : paid;
}

/** The bill as it stands on `day`, when nothing more is paid between `todayKey` and then. */
export function billOn<T extends Bill>(bill: T, todayKey: string, day = todayKey): T {
  const paidMonth = paidUpTo(bill, todayKey);
  const next: T = { ...bill, paidMonth, paid: paidMonth >= monthKey(day) };
  // Only a payment that can still be taken back needs it
  if (!next.paid) delete next.paidBefore;
  return next;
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

/** The month a tap changes: the one owed first or, on a paid bill, the one taken back. */
export const tapMonth = (bill: Bill, todayKey: string) =>
  bill.paid ? paidUpTo(bill, todayKey) : monthKey(billDue(bill, todayKey).date);

/** Marks the payment that is owed first as made, or takes the last one back. */
export function togglePaid({ paidBefore, ...bill }: BillItem, todayKey: string): BillItem {
  const month = monthKey(todayKey);
  const last = addMonths(month, -1);
  // Nothing was missed, as far as is known: every month from the first tracked one on was paid
  const usual = dueIn(bill, last) < (bill.since ?? "") ? "" : last;
  if (bill.paid) {
    return { ...bill, paid: false, paidMonth: paidBefore !== undefined && paidBefore < month ? paidBefore : usual };
  }
  const before = paidUpTo(bill, todayKey);
  const paidMonth = tapMonth(bill, todayKey);
  const paid = paidMonth >= month;
  return { ...bill, paidMonth, paid, ...(paid && before !== usual && { paidBefore: before }) };
}
