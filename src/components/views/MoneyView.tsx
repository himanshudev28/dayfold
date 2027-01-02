"use client";

import React, { useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BellRing, Check, Pencil, PieChart, PiggyBank, Plus, ReceiptIndianRupee, Repeat, Trash2, TrendingDown } from "lucide-react";
import { SPEND_CATEGORIES } from "@/lib/seed";
import { addDays, formatMonth, fromKey, monthKey } from "@/lib/dates";
import { monthSpend } from "@/lib/day";
import { addMonths, billDue, dueIn, paidUpTo } from "@/lib/bills";
import { billLook, jarSteps } from "@/lib/items";
import { budgetOf, CURRENCY, formatMoney, parseAmount } from "@/lib/money";
import { usePlanner } from "@/lib/store";
import { pageShown } from "@/lib/look";
import type { ExpenseItem, PlannerState, SavingsJar, ToneKey } from "@/lib/types";
import { triggerBurst } from "@/components/shared/ConfettiBurst";
import { MoneyListDrawer, type MoneyList } from "@/components/money/MoneyListDrawer";
import { SceneBanner } from "@/components/scene/SceneBanner";
import { MoneyMotif } from "@/components/scene/motifs/money";
import { scrollBehavior } from "@/components/shared/announce";
import {
  CARD,
  CardHead,
  CountUp,
  StatTile,
  TONE_STOPS,
  toneGradient,
  ViewRoot,
} from "@/components/shared/Drawers";

type Category = ExpenseItem["category"];

const CATEGORY: Record<Category, { hex: string; tone: ToneKey }> = {
  Food: { hex: "#e5486a", tone: "coral" },
  Transport: { hex: "#1d8fe1", tone: "sky" },
  Fun: { hex: "#7c5cff", tone: "violet" },
  Home: { hex: "#f5a700", tone: "sun" },
  Health: { hex: "#0e9f6e", tone: "green" },
  Shopping: { hex: "#e0559b", tone: "pink" },
};
const CATEGORIES = Object.keys(CATEGORY) as Category[];


const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
/** The 30-day strip, starting today. */
const billStrip = (todayKey: string) =>
  Array.from({ length: 30 }, (_, i) => {
    const key = addDays(todayKey, i);
    const d = fromKey(key);
    return { key, day: d.getDate(), weekday: d.getDay(), first: d.getDate() === 1 };
  });

/* Donut geometry */
const SLICE_GAP = 1.29;
const donutPoint = (deg: number) => {
  const rad = ((deg - 90) * Math.PI) / 180;
  return `${(100 + 78 * Math.cos(rad)).toFixed(2)} ${(100 + 78 * Math.sin(rad)).toFixed(2)}`;
};
/** Donut arcs for one month; categories with nothing spent get no arc. */
function donutSlices(byCategory: Record<Category, number>) {
  const total = CATEGORIES.reduce((s, c) => s + byCategory[c], 0);
  let before = 0;
  return SPEND_CATEGORIES.map(({ name }) => {
    const amount = Math.round(byCategory[name] * 100) / 100;
    const span = total ? (byCategory[name] / total) * 360 : 0;
    const gap = Math.min(SLICE_GAP, span / 3);
    const from = before + gap;
    const to = before + span - gap;
    before += span;
    return {
      name,
      amount,
      share: total ? byCategory[name] / total : 0,
      color: CATEGORY[name].hex,
      d: span ? `M${donutPoint(from)} A78 78 0 ${to - from > 180 ? 1 : 0} 1 ${donutPoint(to)}` : "",
    };
  });
}

/** A card's subtitle that wraps rather than being cut off. */
const Sub = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
  <span className={`block whitespace-normal ${className}`}>{children}</span>
);

/**
 * Six-month trend geometry, ending with this month. Months with nothing recorded get no point,
 * and `budget` is 0 when there is none to draw.
 */
function spendTrend(state: PlannerState, todayKey: string, budget: number) {
  const months: string[] = [monthKey(todayKey)];
  while (months.length < 6) months.unshift(monthKey(addDays(`${months[0]}-01`, -1)));
  const totals = months.map((m) => monthSpend(state, m).total);
  // Gridlines every 500 (wider past 2.5k), and no more of them than the tallest month or the budget needs
  const top = Math.max(budget, ...totals);
  const step = Math.max(500, Math.ceil(top / 5 / 500) * 500);
  const lines = Math.max(1, Math.ceil(top / step));
  const scale = 128.05 / (step * lines);
  const points = months.map((key, i) => ({
    key,
    month: formatMonth(`${key}-01`).slice(0, 3),
    amount: Math.round(totals[i]),
    x: 44 + i * 115.6,
    y: Math.round((166 - totals[i] * scale) * 100) / 100,
  }));
  const known = points.filter((p) => p.amount > 0);
  const line = known.reduce((path, p, i) => {
    if (i === 0) return `M${p.x} ${p.y}`;
    const p0 = known[Math.max(0, i - 2)];
    const p1 = known[i - 1];
    const p3 = known[Math.min(known.length - 1, i + 1)];
    const n = (v: number) => v.toFixed(2);
    return `${path} C${n(p1.x + (p.x - p0.x) / 6)} ${n(p1.y + (p.y - p0.y) / 6)}, ${n(p.x - (p3.x - p1.x) / 6)} ${n(p.y - (p3.y - p1.y) / 6)}, ${p.x} ${p.y}`;
  }, "");
  return {
    points,
    line,
    area: known.length ? `${line} L${known[known.length - 1].x} 166 L${known[0].x} 166 Z` : "",
    average: known.length ? Math.round(known.reduce((s, p) => s + p.amount, 0) / known.length) : 0,
    grid: Array.from({ length: lines + 1 }, (_, i) => {
      const v = i * step;
      return {
        label: v < 1000 ? formatMoney(v) : `${CURRENCY}${(v / 1000).toFixed(step % 1000 ? 1 : 0)}k`,
        y: 166 - (i * 128.05) / lines,
      };
    }),
    budgetY: Math.round((166 - budget * scale) * 100) / 100,
  };
}

/** "3 mo to go · Mar 2027" at the jar's monthly pace, or nothing when it has none. */
function timeToGo(jar: SavingsJar, todayKey: string) {
  if (jar.saved >= jar.target) return "Goal reached";
  if (!(jar.monthly > 0)) return "";
  const months = Math.ceil((jar.target - jar.saved) / jar.monthly);
  const full = `${addMonths(monthKey(todayKey), months)}-01`;
  return `${months} mo to go · ${formatMonth(full).slice(0, 3)} ${full.slice(0, 4)}`;
}

export function MoneyView() {
  const { state, demo, addExpense, removeExpense, payBill, depositJar, setActiveView, setEditing, todayKey } = usePlanner();
  const [amount, setAmount] = useState("");
  const [label, setLabel] = useState("");
  const [cat, setCat] = useState<Category>("Food");
  const [slice, setSlice] = useState<string | null>(null);
  const [month, setMonth] = useState<number | null>(null);
  /** Bill whose row is under the pointer; its badge on the strip grows. */
  const [billHover, setBillHover] = useState<string | null>(null);
  const [openList, setOpenList] = useState<MoneyList | null>(null);
  const amountInput = useRef<HTMLInputElement>(null);

  /** Null until this person sets one: the stored daily figure is then only a placeholder. */
  const budgets = budgetOf(state, demo);
  const spent = state.expenses.reduce((s, e) => s + e.amount, 0);
  const daily = budgets?.day ?? 0;
  const left = Math.max(0, daily - spent);
  const usedPct = daily ? Math.round((spent / daily) * 100) : 0;
  /** How far past the day's budget, in whole paise; nothing while inside it. */
  const over = budgets ? Math.max(0, Math.round((spent - daily) * 100) / 100) : 0;
  const headline = budgets ? over || left : Math.round(spent * 100) / 100;
  const pillTone = usedPct >= 100 ? "coral" : usedPct >= 80 ? "amber" : "mint";

  const saved = state.savingsJars.reduce((s, j) => s + j.saved, 0);
  const target = state.savingsJars.reduce((s, j) => s + j.target, 0);

  // The month totals from before the planner began are the demo's made-up history
  const history = demo ? state : { ...state, monthBaseline: {} };
  const budget = budgets?.month ?? 0;
  const thisMonth = monthSpend(history, monthKey(todayKey));
  // Whole paise: early in a month a few receipts are the whole of it
  const monthSpent = Math.round(thisMonth.total * 100) / 100;
  const monthName = formatMonth(todayKey);
  const slices = donutSlices(thisMonth.byCategory);
  const biggest = slices.reduce((a, b) => (b.share > a.share ? b : a));
  const perDay = Math.round(thisMonth.total / fromKey(todayKey).getDate());
  const trend = spendTrend(history, todayKey, budget);
  const underPct = budget ? Math.round(((budget - monthSpent) / budget) * 100) : 0;
  const strip = billStrip(todayKey);
  const daysUntil = (bill: (typeof state.bills)[number]) => billDue(bill, todayKey).days;

  const unpaid = state.bills.filter((b) => !b.paid);
  const nextBill = [...unpaid].sort((a, b) => daysUntil(a) - daysUntil(b))[0];
  const dueSoon = unpaid.filter((b) => daysUntil(b) >= 0 && daysUntil(b) <= 3).length;
  const billsTotal = state.bills.reduce((s, b) => s + b.amount, 0);
  const subsTotal = state.bills.filter((b) => billLook(b).sub).reduce((s, b) => s + b.amount, 0);
  // Paid bills sink to the end of the list
  const billRows = [...unpaid, ...state.bills.filter((b) => b.paid)];

  const amountValue = parseAmount(amount);
  const canLog = amountValue > 0 && label.trim().length > 0;
  const activeSlice = slices.find((s) => s.name === slice);

  const logExpense = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!canLog) return;
    addExpense(label, amountValue, cat);
    triggerBurst(e.currentTarget.querySelector<HTMLElement>("button[type=submit]"), "Logged", 680);
    setAmount("");
    setLabel("");
  };

  const monthLeft = Math.round((budget - monthSpent) * 100) / 100;
  const bannerLine = !budgets
    ? "Set a budget to see what is left this month."
    : monthLeft >= 0
      ? `${formatMoney(monthLeft)} left of ${formatMoney(budget)} this month.`
      : `${formatMoney(-monthLeft)} over this month's budget of ${formatMoney(budget)}.`;

  /** The expense form is further down the page: bring it up and start typing. */
  const startExpense = () => {
    amountInput.current?.focus({ preventScroll: true });
    amountInput.current?.scrollIntoView({ behavior: scrollBehavior(), block: "center" });
  };

  return (
    <ViewRoot>
      <SceneBanner
        title="Every coin, calmly counted."
        line={
          <>
            <span className="block">{bannerLine}</span>
            <span className="mt-2 block text-[13px] leading-snug">
              {state.savingsJars.length > 0 ? (
                <>
                  <b>
                    <CountUp value={(saved / Math.max(1, target)) * 100} />%
                  </b>{" "}
                  of all goals saved
                </>
              ) : (
                "No savings goals yet"
              )}
            </span>
            <span className="block text-[13px] leading-snug">
              {!state.bills.length
                ? "No bills yet"
                : !nextBill
                  ? "Every bill is paid"
                  : daysUntil(nextBill) < 0
                    ? `${nextBill.name} is overdue`
                    : `Next bill: ${nextBill.name}, in ${daysUntil(nextBill)}d`}
            </span>
          </>
        }
        motif={MoneyMotif}
        control={
          <>
            <button type="button" onClick={startExpense} className="dl-scene-glass">
              <Plus className="h-4 w-4" />
              Add expense
            </button>
            <button type="button" aria-haspopup="dialog" onClick={() => setOpenList("bill")} className="dl-scene-glass">
              <Repeat className="h-4 w-4" />
              Edit bills
            </button>
            <button type="button" aria-haspopup="dialog" onClick={() => setOpenList("jar")} className="dl-scene-glass">
              <PiggyBank className="h-4 w-4" />
              Edit savings
            </button>
          </>
        }
      />

      {/* Donut + today's spend */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-2">
        <div className={CARD}>
          <CardHead
            icon={PieChart}
            tone="violet"
            title={`Where ${monthName} went`}
            sub={<Sub>{`${formatMoney(monthSpent)} ${budgets ? `of ${formatMoney(budget)} budget` : "spent"} · hover a slice`}</Sub>}
          />
          <div
            className="flex flex-1 flex-col items-center justify-center gap-5 sm:flex-row lg:flex-col xl:flex-row"
            onMouseLeave={() => setSlice(null)}
          >
            <div className="relative w-[220px] shrink-0">
              <svg viewBox="0 0 200 200" className="block w-full overflow-visible" role="img" aria-label={`${monthName} spending by category`}>
                <circle cx="100" cy="100" r="78" fill="none" stroke="var(--dl-surface-2)" strokeWidth="26" />
                {slices.map((s, i) => s.d && (
                  <motion.path
                    key={s.name}
                    d={s.d}
                    fill="none"
                    stroke={s.color}
                    strokeLinecap="round"
                    className="cursor-pointer"
                    initial={{ pathLength: 0, opacity: 0, strokeWidth: 26 }}
                    animate={{
                      pathLength: 1,
                      opacity: slice && slice !== s.name ? 0.35 : 1,
                      strokeWidth: slice === s.name ? 32 : 26,
                    }}
                    transition={{
                      pathLength: { duration: 0.6, delay: 0.1 + i * 0.09, ease: "easeOut" },
                      opacity: { duration: 0.2 },
                      strokeWidth: { type: "spring", stiffness: 320, damping: 20 },
                    }}
                    onMouseEnter={() => setSlice(s.name)}
                  />
                ))}
              </svg>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <motion.div
                  key={activeSlice?.name ?? "month"}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18 }}
                >
                  <p className="text-[11.5px] font-semibold" style={{ color: activeSlice?.color ?? "var(--dl-ink-3)" }}>
                    {activeSlice?.name ?? "This month"}
                  </p>
                  <p className="dl-display text-[30px] leading-none">{formatMoney(activeSlice?.amount ?? monthSpent)}</p>
                  <p className="mt-0.5 text-[11px] text-[var(--dl-ink-3)]">
                    {activeSlice
                      ? `${Math.round(activeSlice.share * 100)}% of spend`
                      : budgets
                        ? `${formatMoney(budget)} budget`
                        : "spent"}
                  </p>
                </motion.div>
              </div>
            </div>
            <div className="grid w-full grid-cols-2 gap-1.5 sm:grid-cols-1 lg:grid-cols-2 xl:grid-cols-1">
              {slices.map((s) => (
                <button
                  key={s.name}
                  type="button"
                  onMouseEnter={() => setSlice(s.name)}
                  onFocus={() => setSlice(s.name)}
                  onBlur={() => setSlice(null)}
                  className="flex min-w-0 cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1.5 text-left transition-colors"
                  style={{ background: slice === s.name ? `var(--dl-soft-${CATEGORY[s.name].tone})` : "none" }}
                >
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.color }} />
                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{s.name}</span>
                  <span className="text-[12.5px] text-[var(--dl-ink-2)] tabular-nums">{formatMoney(s.amount)}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="mt-auto grid grid-cols-3 gap-2 pt-5">
            <StatTile tone="sun" label="Biggest" value={monthSpent ? `${Math.round(biggest.share * 100)}%` : "–"} sub={monthSpent ? biggest.name : "nothing yet"} />
            <StatTile tone="green" label="Left" value={budgets ? formatMoney(Math.max(0, budget - monthSpent)) : "–"} sub={budgets ? "this month" : "no budget set"} />
            <StatTile tone="blue" label="Per day" value={formatMoney(perDay)} sub="on average" />
          </div>
        </div>

        <div className={CARD}>
          <CardHead
            icon={ReceiptIndianRupee}
            tone="coral"
            title="Today's spend"
            sub={<Sub>{`${formatMoney(Math.round(spent * 100) / 100)} spent ${budgets ? `of ${formatMoney(daily)} a day` : "today"}`}</Sub>}
            right={
              <button type="button" onClick={() => setEditing({ kind: "budget" })} className="dl-btn dl-btn-sm dl-btn-ghost">
                <Pencil className="h-3.5 w-3.5" />
                Budget
              </button>
            }
          />
          <div className="rounded-2xl p-4 transition-colors duration-500" style={{ background: budgets ? `var(--dl-${pillTone}-soft)` : "var(--dl-surface-2)" }}>
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-[12px] font-semibold" style={{ color: budgets ? `var(--dl-${pillTone})` : "var(--dl-ink-2)" }}>
                  {!budgets ? "Spent today" : over ? "Over today's budget by" : "Left to spend today"}
                </p>
                <p className="dl-display mt-1 text-[44px] leading-none text-[var(--dl-ink)] tabular-nums">
                  <CountUp
                    value={headline}
                    format={(n) =>
                      Number.isInteger(headline) ? formatMoney(n, { round: true }) : formatMoney(n, { fixed: true })
                    }
                  />
                </p>
              </div>
              {budgets ? (
                <p className="pb-1 text-right text-[12px] text-[var(--dl-ink-2)]">
                  {Math.min(100, usedPct)}%<span className="block text-[var(--dl-ink-3)]">used</span>
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditing({ kind: "budget" })}
                  className="dl-btn dl-btn-primary dl-btn-sm shrink-0 pointer-coarse:min-h-[44px]"
                >
                  Set a budget
                </button>
              )}
            </div>
            {budgets && <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-white">
              {[...state.expenses].sort((a, b) => b.time.localeCompare(a.time)).map((x) => (
                <motion.span
                  key={x.id}
                  className="h-full shrink-0 border-r-2 border-[var(--dl-surface)]"
                  title={`${x.label} · ${formatMoney(x.amount, { fixed: true })}`}
                  style={{ background: CATEGORY[x.category].hex }}
                  initial={{ width: 0 }}
                  animate={{ width: `${(x.amount / Math.max(daily, spent)) * 100}%` }}
                  transition={{ type: "spring", stiffness: 160, damping: 22 }}
                />
              ))}
            </div>}
          </div>

          <form className="mt-4" onSubmit={logExpense}>
            <div className="flex gap-2">
              <input
                ref={amountInput}
                className="dl-input !w-[96px] shrink-0"
                inputMode="decimal"
                placeholder={`${CURRENCY}0.00`}
                aria-label="Amount"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
              <input
                className="dl-input min-w-0 flex-1"
                placeholder="What was it?"
                aria-label="What was it"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
              />
              <button type="submit" className="dl-btn dl-btn-primary h-10 shrink-0" disabled={!canLog}>
                Log
              </button>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Category">
              {CATEGORIES.map((c) => {
                const on = cat === c;
                return (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setCat(c)}
                    className="dl-chip h-7 cursor-pointer px-2.5 text-[12px]"
                    style={{
                      background: on ? CATEGORY[c].hex : "var(--dl-surface-2)",
                      color: on ? "#fff" : "var(--dl-ink-2)",
                      border: `1px solid ${on ? CATEGORY[c].hex : "var(--dl-line)"}`,
                    }}
                  >
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: on ? "#fff" : CATEGORY[c].hex }} />
                    {c}
                  </button>
                );
              })}
            </div>
          </form>

          <div className="mt-5 mb-2 flex items-center justify-between">
            <p className="text-[11px] font-semibold tracking-[0.14em] text-[var(--dl-ink-3)] uppercase">Receipts</p>
            <span className="text-[11.5px] text-[var(--dl-ink-3)]">{state.expenses.length} today</span>
          </div>
          <div className="divide-y divide-[var(--dl-line)]">
            <AnimatePresence initial={false}>
              {state.expenses.map((x) => (
                <motion.div
                  layout="position"
                  key={x.id}
                  initial={{ opacity: 0, x: -14 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="group/row flex min-h-[52px] items-center gap-3 py-2"
                >
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] text-[11px] font-bold"
                    style={{ background: `var(--dl-soft-${CATEGORY[x.category].tone})`, color: CATEGORY[x.category].hex }}
                  >
                    {x.category[0]}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-medium">{x.label}</p>
                    <p className="text-[11.5px] text-[var(--dl-ink-3)]">
                      {x.time} · {x.category}
                    </p>
                  </div>
                  <span className="text-[13.5px] font-semibold tabular-nums">-{formatMoney(x.amount, { fixed: true })}</span>
                  <button
                    type="button"
                    aria-label={`Delete ${x.label}, ${formatMoney(x.amount)}`}
                    onClick={() => removeExpense(x.id)}
                    className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--dl-ink-3)] transition-[opacity,color,background-color] duration-150 group-hover/row:opacity-100 hover:bg-[var(--dl-surface-2)] hover:text-[var(--dl-coral)] focus-visible:opacity-100 [@media(hover:hover)]:opacity-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* Bills */}
      <div className={CARD}>
        <CardHead
          icon={BellRing}
          tone="sun"
          title="Bills & subscriptions"
          sub={
            <Sub>
              {state.bills.length
                ? `${formatMoney(billsTotal)} a month · subscriptions ${formatMoney(subsTotal)}`
                : "No bills yet."}
            </Sub>
          }
          right={
            <>
              {dueSoon > 0 && (
                <span className="dl-chip dl-chip-coral hidden h-7 px-3 text-[12px] sm:inline-flex">
                  <span className="dl-live" />
                  {dueSoon} due in 3 days
                </span>
              )}
              <button type="button" onClick={() => setEditing({ kind: "bill" })} className="dl-btn dl-btn-sm dl-btn-ghost">
                <Plus className="h-3.5 w-3.5" />
                Add bill
              </button>
            </>
          }
        />
        {state.bills.length > 0 && (
          <>
            <div className="dl-fade-x -mx-5 overflow-x-auto px-5 pb-2 sm:-mx-6 sm:px-6">
              <div className="flex min-w-max gap-1.5">
                {strip.map((d, i) => {
                  const today = i === 0;
                  // Ticked only where that day's own payment has been made
                  const due = state.bills
                    .filter((b) => dueIn(b, monthKey(d.key)) === d.key)
                    .map((b) => ({ ...b, paid: monthKey(d.key) <= paidUpTo(b, todayKey) }));
                  const weekend = d.weekday === 0 || d.weekday === 6;
                  return (
                    <div key={i} className="flex w-[46px] flex-col items-center">
                      <div className="flex h-[38px] flex-col-reverse items-center gap-1 pb-1.5">
                        {due.map((b, k) => (
                          <motion.span
                            key={b.id}
                            title={`${b.name} · ${formatMoney(b.amount)}`}
                            initial={{ y: -14, opacity: 0 }}
                            animate={{ y: 0, opacity: b.paid ? 0.5 : 1, scale: billHover === b.id ? 1.25 : 1 }}
                            transition={{
                              type: "spring",
                              stiffness: 300,
                              damping: 16,
                              delay: 0.1 + (i + k) * 0.02,
                              scale: { type: "spring", stiffness: 420, damping: 15 },
                            }}
                            className="flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-bold text-white shadow-sm"
                            style={{ background: toneGradient(billLook(b).tone) }}
                          >
                            {b.paid ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : b.initial}
                          </motion.span>
                        ))}
                      </div>
                      <div
                        className="flex w-full flex-col items-center rounded-2xl py-1.5"
                        style={{
                          background: today
                            ? "var(--dl-primary)"
                            : due.length
                              ? "var(--dl-amber-soft)"
                              : weekend
                                ? "var(--dl-surface-2)"
                                : undefined,
                          color: today ? "#fff" : "var(--dl-ink)",
                          border: today ? "none" : "1px solid var(--dl-line)",
                        }}
                      >
                        <span className="text-[10px] font-semibold" style={{ color: today ? "#ffffffcc" : "var(--dl-ink-3)" }}>
                          {WEEKDAYS[d.weekday]}
                        </span>
                        <span className="text-[14px] font-semibold tabular-nums">{d.day}</span>
                      </div>
                      {d.first && (
                        <span className="mt-1 text-[9.5px] font-bold tracking-wider text-[var(--dl-ink-3)] uppercase">
                          {formatMonth(d.key).slice(0, 3)}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-x-6 border-t border-[var(--dl-line)] sm:grid-cols-2 lg:grid-cols-3">
              {billRows.map((b) => {
                const look = billLook(b);
                return (
                  <motion.div
                    layout="position"
                    key={b.id}
                    transition={{ type: "spring", stiffness: 320, damping: 32 }}
                    onMouseEnter={() => setBillHover(b.id)}
                    onMouseLeave={() => setBillHover(null)}
                    className="relative flex min-h-[60px] items-center gap-3 border-b border-[var(--dl-line)] py-2.5"
                  >
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px]"
                      style={{
                        background: `var(--dl-soft-${look.tone})`,
                        color: look.tone === "ink" ? "var(--dl-slate)" : `var(--dl-tone-${look.tone})`,
                      }}
                    >
                      {look.sub ? <Repeat className="h-4 w-4" /> : <span className="text-[13px] font-bold">{b.initial}</span>}
                    </span>
                    <button
                      type="button"
                      title="Edit"
                      onClick={() => setEditing({ kind: "bill", id: b.id })}
                      className="group min-w-0 flex-1 cursor-pointer text-left"
                    >
                      <span
                        className={`flex items-center gap-1.5 text-[13.5px] font-semibold ${b.paid ? "text-[var(--dl-ink-3)] line-through" : ""}`}
                      >
                        <span className="sr-only">Edit: </span>
                        <span className="truncate">{b.name}</span>
                        <Pencil className="h-3 w-3 shrink-0 text-[var(--dl-ink-3)] group-hover:text-[var(--dl-primary)]" />
                      </span>
                      <span
                        className="block truncate text-[12px]"
                        style={{ color: !b.paid && daysUntil(b) <= 3 ? "var(--dl-coral)" : "var(--dl-ink-3)" }}
                      >
                        {b.paid ? "Paid for this cycle" : billDue(b, todayKey).label} · {formatMoney(b.amount)}
                      </span>
                    </button>
                    <AnimatePresence initial={false}>
                      {b.paid && (
                        <motion.span
                          aria-hidden="true"
                          initial={{ scale: 2.2, opacity: 0, rotate: -24 }}
                          animate={{ scale: 1, opacity: 0.9, rotate: -16 }}
                          exit={{ opacity: 0, scale: 0.8 }}
                          transition={{ type: "spring", stiffness: 420, damping: 18 }}
                          className="pointer-events-none absolute top-1 right-[70px] rounded-md border-2 bg-white/70 px-2 py-0.5 text-[11px] font-extrabold tracking-[0.2em]"
                          style={{ borderColor: "var(--dl-mint)", color: "var(--dl-mint)" }}
                        >
                          PAID
                        </motion.span>
                      )}
                    </AnimatePresence>
                    <button
                      type="button"
                      aria-pressed={b.paid}
                      aria-label={b.paid ? `${b.name} paid. Mark as not paid` : `Mark ${b.name} as paid`}
                      onClick={(e) => {
                        payBill(b.id);
                        if (!b.paid) triggerBurst(e, "Paid!", 780);
                      }}
                      className="dl-btn dl-btn-sm shrink-0"
                      style={
                        b.paid
                          ? { background: "var(--dl-mint-soft)", border: "1px solid transparent", color: "var(--dl-mint)" }
                          : { background: "var(--dl-surface)", border: "1px solid var(--dl-line)", color: "var(--dl-ink)" }
                      }
                    >
                      {b.paid ? (
                        <>
                          <Check className="h-3.5 w-3.5" strokeWidth={3} />
                          Paid
                        </>
                      ) : (
                        "Mark as paid"
                      )}
                    </button>
                  </motion.div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Savings jars */}
      {state.savingsJars.length > 0 && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5 sm:grid-cols-3">
          {state.savingsJars.map((jar) => (
            <Jar
              key={jar.id}
              jar={jar}
              note={timeToGo(jar, todayKey)}
              // One jar's link takes a second line: the others leave room for it, so the jars stay level
              twoLines={state.savingsJars.some((j) => j.id === "j1")}
              onDeposit={(n) => depositJar(jar.id, n)}
              onOpenPlans={jar.id === "j1" && pageShown(state, "plans") ? () => setActiveView("plans") : undefined}
              onEdit={() => setEditing({ kind: "jar", id: jar.id })}
            />
          ))}
        </div>
      )}
      <button
        type="button"
        onClick={() => setEditing({ kind: "jar" })}
        className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-[22px] border border-dashed border-[var(--dl-line-2)] py-3.5 text-[13px] font-semibold text-[var(--dl-ink-2)] transition-colors hover:border-[var(--dl-primary)] hover:text-[var(--dl-primary)]"
      >
        <PiggyBank className="h-4 w-4" />
        Add a savings jar
      </button>

      {/* Six months of spending */}
      <div className={CARD}>
        <CardHead
          icon={TrendingDown}
          tone="sky"
          title="Six months of spending"
          sub={
            <Sub>
              {!trend.average ? (
                "Nothing recorded yet"
              ) : (
                <>
                  Averaging {formatMoney(trend.average)} a month
                  {budgets && monthSpent > 0 && (
                    <>
                      {" "}
                      · {monthName.slice(0, 3)} is{" "}
                      <b className={underPct >= 0 ? "text-[var(--dl-mint)]" : "text-[var(--dl-coral)]"}>
                        {Math.abs(underPct)}% {underPct >= 0 ? "under" : "over"}
                      </b>{" "}
                      budget
                    </>
                  )}
                </>
              )}
            </Sub>
          }
          right={
            <div className="hidden items-center gap-3 text-[12px] text-[var(--dl-ink-2)] sm:flex">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-4 rounded-full" style={{ background: "var(--dl-ai)" }} />
                Spent
              </span>
              {budgets && (
                <span className="flex items-center gap-1.5">
                  <span className="h-0 w-4 border-t-2 border-dashed" style={{ borderColor: "var(--dl-coral)" }} />
                  Budget
                </span>
              )}
            </div>
          }
        />
        <div className="-mx-5 overflow-x-auto px-5 sm:mx-0 sm:px-0">
          <div className="relative min-w-[560px]" onMouseLeave={() => setMonth(null)}>
            <svg viewBox="0 0 640 200" className="block w-full" role="img" aria-label={`Spending from ${formatMonth(`${trend.points[0].key}-01`)} to ${monthName}, ${formatMoney(trend.average)} a month on average`}>
              <defs>
                <linearGradient id="dl-trend-area" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#7c5cff" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="var(--dl-primary)" stopOpacity="0" />
                </linearGradient>
                <linearGradient id="dl-trend-line" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="var(--dl-primary)" />
                  <stop offset="60%" stopColor="#7c5cff" />
                  <stop offset="100%" stopColor="#c55cf5" />
                </linearGradient>
              </defs>
              {trend.grid.map(({ label: text, y }) => (
                <g key={text}>
                  <line x1="44" x2="622" y1={y} y2={y} stroke="var(--dl-track)" />
                  <text x="36" y={y + 4} textAnchor="end" fontSize="10.5" fill="var(--dl-ink-3)">
                    {text}
                  </text>
                </g>
              ))}
              <motion.path
                d={trend.area}
                fill="url(#dl-trend-area)"
                initial={{ opacity: 0 }}
                whileInView={{ opacity: 1 }}
                viewport={{ once: true }}
                transition={{ delay: 0.6, duration: 0.6 }}
              />
              <motion.path
                d={trend.line}
                fill="none"
                stroke="url(#dl-trend-line)"
                strokeWidth="3.5"
                strokeLinecap="round"
                initial={{ pathLength: 0 }}
                whileInView={{ pathLength: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
              />
              {budgets && (
                <>
                  <line x1="44" x2="622" y1={trend.budgetY} y2={trend.budgetY} stroke="#e5486a" strokeWidth="1.5" strokeDasharray="6 6" />
                  <text x="622" y={trend.budgetY - 6} textAnchor="end" fontSize="10.5" fontWeight="600" fill="#e5486a">
                    Budget {formatMoney(budget)}
                  </text>
                </>
              )}
              {month !== null && (
                <line
                  x1={trend.points[month].x}
                  x2={trend.points[month].x}
                  y1="18"
                  y2="166"
                  stroke="var(--dl-primary)"
                  strokeWidth="1.5"
                  strokeDasharray="3 4"
                />
              )}
              {trend.points.map((m, i) => (
                <g key={m.key}>
                  {m.amount > 0 && <circle
                    cx={m.x}
                    cy={m.y}
                    r={month === i ? 8 : 5}
                    fill="var(--dl-surface)"
                    stroke={budgets && m.amount > budget ? "#e5486a" : "#7c5cff"}
                    strokeWidth="3"
                    style={{ transition: "r 0.2s cubic-bezier(0.34,1.56,0.64,1)" }}
                  />}
                  <text
                    x={m.x}
                    y="190"
                    textAnchor="middle"
                    fontSize="11.5"
                    fontWeight={month === i ? 700 : 500}
                    fill={month === i ? "var(--dl-ink)" : "var(--dl-ink-3)"}
                  >
                    {m.month}
                  </text>
                  <rect
                    x={m.x - 57.8}
                    y="0"
                    width="115.6"
                    height="200"
                    fill="transparent"
                    className="cursor-crosshair"
                    onMouseEnter={() => setMonth(i)}
                  />
                </g>
              ))}
            </svg>
            {month !== null && (
              <div
                className="pointer-events-none absolute z-10 rounded-xl px-3 py-2 text-white shadow-lg"
                style={{
                  left: `clamp(44px, ${(trend.points[month].x / 640) * 100}%, calc(100% - 44px))`,
                  // Above the point, or below it when there is no room left on top
                  top: `calc(${(trend.points[month].y / 200) * 100}% ${trend.points[month].y > 90 ? "- 14px" : "+ 14px"})`,
                  translate: trend.points[month].y > 90 ? "-50% -100%" : "-50% 0",
                  background: "var(--dl-solid)",
                }}
              >
                <p className="text-[11px] text-white/70">{trend.points[month].month}</p>
                <p className="text-[15px] font-semibold tabular-nums">{trend.points[month].amount ? formatMoney(trend.points[month].amount) : "No data"}</p>
                {(budgets || !trend.points[month].amount) && (
                  <p
                    className="text-[11px] whitespace-nowrap"
                    style={{ color: budgets && trend.points[month].amount > budget ? "#ff8fa6" : "#7fe3bd" }}
                  >
                    {trend.points[month].amount
                      ? `${formatMoney(Math.abs(budget - trend.points[month].amount))} ${trend.points[month].amount > budget ? "over" : "under"}`
                      : "Nothing recorded"}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      <MoneyListDrawer list={openList} onClose={() => setOpenList(null)} />
    </ViewRoot>
  );
}

const JAR_D =
  "M40 54 Q30 64 30 94 L30 205 Q30 228 55 228 L125 228 Q150 228 150 205 L150 94 Q150 64 140 54 Z";
const JAR_FOAM: Partial<Record<ToneKey, string>> = { sky: "#bfe6ff", violet: "#ddd2ff", green: "#c3f2dc" };

function Jar({
  jar,
  note,
  twoLines,
  onDeposit,
  onOpenPlans,
  onEdit,
}: {
  jar: SavingsJar;
  note: string;
  twoLines: boolean;
  onDeposit: (amount: number) => void;
  onOpenPlans?: () => void;
  onEdit: () => void;
}) {
  const [drops, setDrops] = useState(0);
  const pct = Math.min(100, (jar.saved / jar.target) * 100);
  const full = jar.saved >= jar.target;
  const [light, dark] = TONE_STOPS[jar.tone];
  const coins = Math.floor(pct / 8);

  const deposit = (e: React.MouseEvent | React.KeyboardEvent, amount: number) => {
    if (full) return;
    onDeposit(amount);
    setDrops((n) => n + 1);
    triggerBurst(
      e.currentTarget as HTMLElement,
      jar.saved + amount >= jar.target ? "Jar full!" : `+${formatMoney(amount)}`,
      720
    );
  };

  return (
    <div className="dl-card relative flex h-full min-w-0 flex-col overflow-hidden p-5 sm:p-6">
      {/* The note sits under the head, across the whole card: beside the percent it wraps into a tall column */}
      <CardHead
        className="mb-1.5 items-center!"
        icon={PiggyBank}
        tone={jar.tone}
        title={jar.name}
        sub={null}
        right={
          <>
            <span className="text-[13px] font-semibold tabular-nums" style={{ color: `var(--dl-tone-${jar.tone})` }}>
              <CountUp value={pct} />%
            </span>
            <button
              type="button"
              aria-label={`Edit: ${jar.name}`}
              title="Edit"
              onClick={onEdit}
              className="cursor-pointer rounded-md p-1 text-[var(--dl-ink-3)] hover:text-[var(--dl-primary)]"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          </>
        }
      />
      <p className={`mb-3 text-[13px] text-[var(--dl-ink-2)] ${twoLines ? "sm:min-h-[2lh]" : ""}`}>
        {note}
        {onOpenPlans && (
          <a
            href="#plans"
            onClick={(e) => {
              e.preventDefault();
              onOpenPlans();
            }}
            className="block w-fit font-semibold text-[var(--dl-primary)] hover:underline"
          >
            Goal in Plans ↗
          </a>
        )}
      </p>
      <div
        className="relative -mx-1 rounded-2xl"
        style={{ background: `linear-gradient(180deg, transparent 0%, var(--dl-soft-${jar.tone}) 100%)` }}
      >
        <motion.div
          role="button"
          tabIndex={0}
          title={`Tap to add ${formatMoney(10)}`}
          aria-label={`Add ${formatMoney(10)} to ${jar.name}`}
          whileHover={{ rotate: -2, scale: 1.02 }}
          whileTap={{ scale: 0.96 }}
          onClick={(e) => deposit(e, 10)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" && e.key !== " ") return;
            e.preventDefault();
            deposit(e, 10);
          }}
          className="relative mx-auto w-[160px] max-w-full cursor-pointer"
        >
          <motion.div
            key={drops}
            animate={drops ? { rotate: [0, -4, 3, -1.5, 0] } : undefined}
            transition={{ duration: 0.6, delay: 0.35 }}
            style={{ transformOrigin: "50% 100%" }}
          >
            <svg viewBox="0 0 180 240" className="block h-[190px] w-full" aria-hidden="true">
              <defs>
                <clipPath id={`dl-jar-${jar.id}`}>
                  <path d={JAR_D} />
                </clipPath>
                <linearGradient id={`dl-jar-fill-${jar.id}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={light} />
                  <stop offset="100%" stopColor={dark} />
                </linearGradient>
              </defs>
              <g clipPath={`url(#dl-jar-${jar.id})`}>
                {/* White in both themes, so the empty glass still shows on a dark card */}
                <rect width="180" height="240" fill="#ffffff" opacity="0.6" />
                <g
                  style={{
                    transform: `translateY(${(222 - 1.46 * pct).toFixed(2)}px)`,
                    transition: "transform 1s cubic-bezier(0.34,1.56,0.64,1)",
                  }}
                >
                  <rect width="180" height="240" fill={`url(#dl-jar-fill-${jar.id})`} />
                  <path
                    className="dl-wave"
                    d="M-90 0 Q-67 -8 -45 0 T0 0 T45 0 T90 0 T135 0 T180 0 T225 0 L225 6 L-90 6 Z"
                    fill={JAR_FOAM[jar.tone] ?? light}
                  />
                </g>
                {Array.from({ length: coins }).map((_, i) => (
                  <ellipse
                    key={i}
                    cx={50 + ((i * 37) % 82)}
                    cy={222 - 9 * Math.floor(i / 3)}
                    rx="13"
                    ry="4.5"
                    fill="#ffc53d"
                    stroke="#d48a00"
                    strokeWidth="1.2"
                    opacity="0.9"
                  />
                ))}
              </g>
              <path d={JAR_D} fill="none" stroke="#c9d3e6" strokeWidth="3" />
              <path d="M44 92 L44 190" stroke="#ffffff" strokeWidth="6" strokeLinecap="round" opacity="0.75" />
              <rect x="34" y="34" width="112" height="22" rx="6" fill={dark} opacity="0.85" />
              <rect x="34" y="34" width="112" height="7" rx="3" fill="#ffffff" opacity="0.35" />
              <g transform="rotate(-4 90 150)">
                <rect x="58" y="128" width="64" height="34" rx="5" fill="#ffffff" opacity="0.92" />
                <text x="90" y="143" textAnchor="middle" fontSize="11" fontWeight="700" fill="#0e1530">
                  {formatMoney(jar.saved)}
                </text>
                <text x="90" y="155" textAnchor="middle" fontSize="8.5" fill="#696f82">
                  of {formatMoney(jar.target)}
                </text>
              </g>
            </svg>
          </motion.div>
          {drops > 0 && (
            <motion.span
              key={`coin-${drops}`}
              aria-hidden="true"
              className="pointer-events-none absolute top-3 left-1/2 -ml-2.5 h-5 w-5 rounded-full border-2 border-[#d48a00] bg-[#ffc53d]"
              initial={{ y: -46, rotate: 0, opacity: 0 }}
              animate={{ y: 110, rotate: 200, opacity: [0, 1, 1, 0] }}
              transition={{ duration: 0.8, ease: [0.55, 0, 0.75, 0.4] }}
            />
          )}
          {/* Stamped once the goal is met, after the last coin has dropped */}
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
            <AnimatePresence initial={false}>
              {full && (
                <motion.span
                  initial={{ scale: 2.2, opacity: 0, rotate: -24 }}
                  animate={{ scale: 1, opacity: 1, rotate: -14 }}
                  exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.15 } }}
                  transition={{ type: "spring", stiffness: 420, damping: 18, delay: 0.35 }}
                  className="rounded-full border-[2.5px] border-dashed bg-white/90 px-3 py-1 text-[13px] font-extrabold tracking-[0.2em]"
                  style={{ borderColor: "#0e9f6e", color: "#0e9f6e" }}
                >
                  FUNDED
                </motion.span>
              )}
            </AnimatePresence>
          </span>
        </motion.div>
      </div>
      <div className="mt-3">
        <div className="h-1.5 overflow-hidden rounded-full bg-[var(--dl-track)]">
          <div
            className="h-full rounded-full transition-[width] duration-700"
            style={{ background: `var(--dl-tone-${jar.tone})`, width: `${pct}%` }}
          />
        </div>
        <p className="mt-2 flex justify-between gap-2 text-[12px] text-[var(--dl-ink-3)]">
          <span>
            <b className="font-semibold text-[var(--dl-ink)]">{formatMoney(jar.saved)}</b> of {formatMoney(jar.target)}
          </span>
          {jar.monthly > 0 && <span>{formatMoney(jar.monthly)} / month</span>}
        </p>
      </div>
      <div className="mt-auto flex gap-2 pt-4">
        {jarSteps(jar).map((n) => (
          <button
            key={n}
            type="button"
            disabled={full}
            onClick={(e) => deposit(e, n)}
            className="dl-btn dl-btn-ghost h-9 min-w-0 flex-1 px-0"
          >
            +{formatMoney(n)}
          </button>
        ))}
        {jar.monthly > 0 && <button
          type="button"
          disabled={full}
          title="Add this month's saving"
          onClick={(e) => deposit(e, jar.monthly)}
          className="dl-btn h-9 min-w-0 flex-[1.4] px-0"
          style={{ background: `var(--dl-tone-${jar.tone})`, color: "var(--dl-on-tone)" }}
        >
          <Plus className="dl-hop-icon h-4 w-4" />
          {formatMoney(jar.monthly)}
        </button>}
      </div>
    </div>
  );
}
