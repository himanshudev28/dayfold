"use client";

/* The reading goal: the ring for the year, the two goals and the last fortnight of pages. */
import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Pencil, Target } from "lucide-react";
import { CARD, CardHead, CountUp } from "@/components/shared/Drawers";
import { addDays, fromKey } from "@/lib/dates";
import { BAR_DAYS, type ReadingHistory } from "@/lib/library/charts";
import { MAX_GOAL, parseGoal, setGoals, type Goals } from "@/lib/library/goals";
import { extrasOf } from "@/lib/planner-docs";
import { usePlanner } from "@/lib/store";
import type { ToneKey } from "@/lib/types";

const TICKS = 30;
const TICK_TONES: ToneKey[] = ["blue", "coral", "green", "violet", "sun", "sky"];

export const shortDay = (d: Date) => `${d.getDate()} ${d.toLocaleDateString("en-GB", { month: "short" }).slice(0, 3)}`;
export const weekday = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "short" });

export function ReadingGoal({
  goals,
  readCount,
  year,
  daysLeft,
  history,
  bare,
}: {
  goals: Goals;
  readCount: number;
  year: string;
  daysLeft: number;
  history: ReadingHistory;
  /** No book yet, so there are no pages to talk about. */
  bare: boolean;
}) {
  const { state, demo, change, showToast, todayKey } = usePlanner();
  const [editing, setEditing] = useState(false);
  const [books, setBooks] = useState("");
  const [pages, setPages] = useState("");
  const [bar, setBar] = useState<number | null>(null);
  const goal = goals.books;
  const toGo = goal === null ? 0 : Math.max(0, goal - readCount);
  /** Short of an even pace through the year. */
  const behind = goal === null ? 0 : Math.max(0, Math.round(goal * (1 - (daysLeft - 1) / 365)) - readCount);
  const ticks = Math.min(TICKS, goal ?? 0);
  const filled = goal ? Math.floor((Math.min(readCount, goal) / goal) * ticks) : 0;

  /* Focus goes back to the button that opened the form */
  const trigger = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (editing) wasEditing.current = true;
    else if (wasEditing.current) {
      wasEditing.current = false;
      trigger.current?.focus({ preventScroll: true });
    }
  }, [editing]);

  const open = () => {
    setBooks(goals.books === null ? "" : String(goals.books));
    setPages(goals.pages === null ? "" : String(goals.pages));
    setEditing(true);
  };

  const dayFrom = (i: number) => fromKey(addDays(todayKey, i - (BAR_DAYS - 1)));
  // The demo's own line is an average; one the person set is their goal
  const line = goals.pages;
  const lineWord = demo && !extrasOf(state).pagesGoal ? "avg" : "goal";
  const max = Math.max(1, ...history.bars, line ?? 0);

  return (
    <div className={CARD} data-testid="reading-goal">
      <CardHead
        icon={Target}
        tone="green"
        title="Reading goal"
        sub={goal === null ? `Books in ${year}` : `${goal} ${goal === 1 ? "book" : "books"} in ${year}`}
        right={
          !editing && (
            <button ref={trigger} type="button" onClick={open} className="dl-btn dl-btn-ghost dl-btn-sm pointer-coarse:min-h-[44px]">
              <Pencil className="h-3.5 w-3.5" />
              {goal === null && goals.pages === null ? "Set a goal" : "Edit goals"}
            </button>
          )
        }
      />
      {editing ? (
        <form
          aria-label="Reading goals"
          className="my-auto flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const next = { books: parseGoal(books), pages: parseGoal(pages) };
            change((s) => setGoals(s, demo, next));
            showToast({ title: "Changes saved", subtitle: "Your reading goals.", tone: "green", icon: "check" });
            setEditing(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setEditing(false);
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            {(
              [
                ["Books this year", books, setBooks],
                ["Pages a day", pages, setPages],
              ] as const
            ).map(([label, value, set], i) => (
              <label key={label} className="block min-w-0">
                <span className="dl-eyebrow">{label}</span>
                <input
                  autoFocus={i === 0}
                  type="number"
                  min={1}
                  max={MAX_GOAL}
                  inputMode="numeric"
                  className="dl-input mt-1.5 min-h-[44px]"
                  value={value}
                  onChange={(e) => set(e.target.value)}
                />
              </label>
            ))}
          </div>
          <p className="text-[12px] text-[var(--dl-ink-3)]">
            {demo ? "Leave one empty to go back to the demo's own." : "Leave one empty for no goal."}
          </p>
          <div className="flex gap-2">
            <button type="submit" className="dl-btn dl-btn-primary min-h-[44px] flex-1">
              Save goals
            </button>
            <button type="button" onClick={() => setEditing(false)} className="dl-btn dl-btn-ghost min-h-[44px]">
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className={`flex items-center gap-5 ${demo || history.any ? "" : "my-auto"}`}>
          <GoalRing count={readCount} goal={goal} />
          <div className="min-w-0">
            <p className="dl-display text-[22px] leading-tight">
              {goal === null
                ? "No goal yet."
                : behind
                  ? `${behind} behind. Easy catch-up.`
                  : toGo
                    ? "Right on pace."
                    : "Goal reached. Bravo!"}
            </p>
            <p className="mt-1 text-[13px] text-[var(--dl-ink-2)]">
              {goal === null ? "" : `${toGo} to go · `}
              {daysLeft} {daysLeft === 1 ? "day" : "days"} left this year
            </p>
            {ticks > 0 && (
              <div className="mt-2 flex gap-[3px]" aria-hidden="true">
                {Array.from({ length: ticks }).map((_, i) => (
                  <motion.span
                    key={i}
                    className="h-4 max-w-[5px] min-w-0 flex-1 origin-bottom rounded-[2px]"
                    style={{ background: i < filled ? `var(--dl-tone-${TICK_TONES[i % TICK_TONES.length]})` : "var(--dl-line)" }}
                    initial={{ scaleY: 0 }}
                    animate={{ scaleY: 1 }}
                    transition={{ type: "spring", stiffness: 400, damping: 18, delay: 0.2 + i * 0.025 }}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      {demo || history.any ? (
        <div className="mt-auto pt-6">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold tracking-[0.14em] text-[var(--dl-ink-3)] uppercase">
              Pages a day · last 14 days
            </p>
            <span className="text-[12.5px] font-semibold text-[var(--dl-ink-2)] tabular-nums">
              {bar === null ? (
                <>
                  <CountUp value={history.bars.reduce((s, n) => s + n, 0)} /> pages
                </>
              ) : (
                `${bar === BAR_DAYS - 1 ? "Today" : `${weekday(dayFrom(bar))} ${shortDay(dayFrom(bar))}`} · ${history.bars[bar]}`
              )}
            </span>
          </div>
          <div
            className="relative mt-4 flex h-[110px] items-end gap-[5px]"
            role="img"
            aria-label={`Pages over the last 14 days, oldest first: ${history.bars.join(", ")}`}
            onMouseLeave={() => setBar(null)}
          >
            {line !== null && (
              <div
                className="pointer-events-none absolute inset-x-0 border-t border-dashed"
                style={{ bottom: `${(line / max) * 100}%`, borderColor: "var(--dl-line-2)" }}
              >
                <span className="absolute -top-[18px] left-0 z-10 rounded bg-[var(--dl-surface)]/80 px-1 text-[10.5px] font-semibold text-[var(--dl-ink-3)]">
                  {lineWord} {line}
                </span>
              </div>
            )}
            {history.bars.map((n, i) => (
              <div
                key={i}
                data-bar
                data-pages={n}
                className="relative flex h-full min-w-0 flex-1 items-end"
                onMouseEnter={() => setBar(i)}
                title={`${i === BAR_DAYS - 1 ? "Today" : shortDay(dayFrom(i))} · ${n} pages`}
              >
                <motion.div
                  className="w-full rounded-[6px] transition-opacity duration-200"
                  style={{
                    background: i === BAR_DAYS - 1 ? "var(--dl-ai)" : "linear-gradient(#5ec8ff, #1d8fe1)",
                    opacity: bar === null || bar === i ? 1 : 0.4,
                  }}
                  initial={{ height: "0%" }}
                  animate={{ height: `${Math.max(3, (n / max) * 100)}%` }}
                  transition={{ type: "spring", stiffness: 170, damping: 18, delay: i * 0.03 }}
                />
              </div>
            ))}
          </div>
        </div>
      ) : (
        !bare && <p className="mt-4 text-[12.5px] text-[var(--dl-ink-3)]">Pages you log show up here, day by day.</p>
      )}
    </div>
  );
}

function GoalRing({ count, goal }: { count: number; goal: number | null }) {
  const r = 46;
  const length = 2 * Math.PI * r;
  return (
    <div className="group relative shrink-0">
      <svg
        width="116"
        height="116"
        viewBox="0 0 116 116"
        className="-rotate-90 transition-transform duration-500 group-hover:rotate-[-80deg]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="dl-lib-ring" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#2fd39a" />
            <stop offset="100%" stopColor="#1d8fe1" />
          </linearGradient>
        </defs>
        <circle cx="58" cy="58" r={r} fill="none" stroke="var(--dl-mint-soft)" strokeWidth="11" />
        {goal !== null && (
          <motion.circle
            cx="58"
            cy="58"
            r={r}
            fill="none"
            stroke="url(#dl-lib-ring)"
            strokeWidth="11"
            strokeLinecap="round"
            strokeDasharray={length}
            initial={{ strokeDashoffset: length }}
            animate={{ strokeDashoffset: length * (1 - Math.min(1, count / goal)) }}
            transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <p className="dl-display text-[34px] leading-none">
          <CountUp value={count} />
        </p>
        <p className="text-[11px] font-semibold text-[var(--dl-ink-3)]">
          {goal === null ? (count === 1 ? "book" : "books") : `of ${goal} books`}
        </p>
      </div>
    </div>
  );
}
