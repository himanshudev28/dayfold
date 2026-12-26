import { addDays, daysInMonth, diffDays, monthKey } from "@/lib/dates";
import { BillItem } from "@/lib/types";

/**
 * The date a monthly bill is next due and how far off it is. An unpaid bill
 * whose day has passed this month is overdue (negative days).
 */
export function billDue(bill: Pick<BillItem, "dueDay" | "paid" | "since">, todayKey: string) {
  const inMonth = (month: string) => {
    const day = Math.min(Math.max(bill.dueDay, 1), daysInMonth(`${month}-01`));
    return `${month}-${String(day).padStart(2, "0")}`;
  };
  let date = inMonth(monthKey(todayKey));
  const overdue = !bill.paid && date < todayKey && date >= (bill.since ?? "");
  if (date < todayKey && !overdue) {
    date = inMonth(monthKey(addDays(`${monthKey(todayKey)}-01`, daysInMonth(todayKey))));
  }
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
