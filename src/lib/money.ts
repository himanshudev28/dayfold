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
