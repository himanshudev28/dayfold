/** The one place that knows Dayfold's currency. Amounts are stored as plain numbers. */
export const CURRENCY = "₹";

const whole = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const paise = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * ₹1,250 · ₹4.50 · ₹1,20,000 · -₹10. Paise show only when there are some;
 * pass `fixed` for lists where every row should line up (₹10.00).
 */
export function formatMoney(amount: number, opts: { fixed?: boolean; round?: boolean } = {}): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(opts.round ? Math.round(safe) : safe);
  const cents = Math.round(abs * 100);
  const text = opts.fixed || cents % 100 !== 0 ? paise.format(cents / 100) : whole.format(cents / 100);
  return `${safe < 0 && cents > 0 ? "-" : ""}${CURRENCY}${text}`;
}

/** Reads "4.5", "₹1,20,000", "Rs. 250", "250 rupees" or "1,50" (decimal comma). A typed $ still counts. Anything else is 0. */
export function parseAmount(text: string) {
  let t = text.trim().replace(/^(₹|rs\.?|inr|\$)\s*/i, "").replace(/\s*rupees?$/i, "");
  if (/^(\d{1,3}(,\d{3})+|\d{1,2}(,\d{2})*,\d{3})(\.\d*)?$/.test(t)) t = t.replace(/,/g, "");
  else if (/^\d*,\d{1,2}$/.test(t)) t = t.replace(",", ".");
  return /^(\d+\.?\d{0,2}|\.\d{1,2})$/.test(t) ? parseFloat(t) : 0;
}

/** The month's budget until one is set. */
const MONTH_BUDGET = 2400;
export const monthBudget = (state: { monthBudget?: number }) => state.monthBudget ?? MONTH_BUDGET;

/**
 * The budget to show, or null when there is none to show. It is set once the
 * month's is there; until then only the demo has figures of its own.
 */
export const budgetOf = (
  state: { monthBudget?: number; dailyBudget: number },
  demo: boolean,
): { day: number; month: number } | null =>
  state.monthBudget !== undefined || demo ? { day: state.dailyBudget, month: monthBudget(state) } : null;

/** A planner saved by a Dayfold that does not know the month's budget says nothing about it, so the one here stays. */
export const keepBudget = <T extends { monthBudget?: number }>(saved: T, here: { monthBudget?: number }): T =>
  saved.monthBudget === undefined && here.monthBudget !== undefined ? { ...saved, monthBudget: here.monthBudget } : saved;

/** A new planner over one with a budget starts at its own, or the usual one: it is never taken away, or older versions could do it too. */
export const resetBudget = <T extends { monthBudget?: number }>(fresh: T, here: { monthBudget?: number }): T =>
  here.monthBudget === undefined ? fresh : { ...fresh, monthBudget: fresh.monthBudget ?? MONTH_BUDGET };
