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
