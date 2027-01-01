"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Flame,
  Footprints,
  Moon,
  Sparkles,
  Target,
  Timer,
  Wallet,
  X,
} from "lucide-react";
import { WEEKDAY_SHORT, addDays, diffDays, fromKey, weekKeys, weekStart, weekdayIndex } from "@/lib/dates";
import { recordFor, weekRecords } from "@/lib/day";
import { formatMoney } from "@/lib/money";
import { usePlanner } from "@/lib/store";
import type { WeeklyReview } from "@/lib/types";
import { triggerBurst } from "@/components/shared/ConfettiBurst";
import { useDialog } from "./useDialog";

interface WeeklyReviewModalProps {
  open: boolean;
  onClose: () => void;
}

const STEPS = ["Numbers", "Habits", "Highlights", "Goals", "Next week"];
const TITLES = ["Your week in numbers", "Habits", "Highlights", "Goals", "Plan next week"];

export function WeeklyReviewModal({ open, onClose }: WeeklyReviewModalProps) {
  const { state, todayKey, toggleMilestone, saveWeeklyReview, mode } = usePlanner();
  const [step, setStep] = useState(0);
  const [mounted, setMounted] = useState(false);
  const [done, setDone] = useState(false);
  const doneRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // "Finish review" goes away with its step, so the keyboard moves on to "Close"
  useEffect(() => {
    if (done) doneRef.current?.focus();
  }, [done]);

  /** A finished review starts from the beginning next time; a half-done one stays where it was. */
  const close = () => {
    if (done) {
      setDone(false);
      setStep(0);
    }
    onClose();
  };

  const ref = useDialog<HTMLDivElement>(open && mounted, close);

  if (!open || !mounted) return null;

  const monday = weekStart(todayKey);
  // ISO week number: the week belongs to the year that holds its Thursday
  const thursday = addDays(monday, 3);
  const weekNo = Math.floor(diffDays(`${thursday.slice(0, 4)}-01-01`, thursday) / 7) + 1;
  const written: Partial<WeeklyReview> | undefined = state.weeklyReviews[monday];
  const review = { highlight: written?.highlight ?? "", nextFocus: written?.nextFocus ?? "" };
  // Only what was typed is written. A blank for the other line would replace, at the next
  // sync, what another device wrote there
  const patchReview = (p: Partial<WeeklyReview>) => saveWeeklyReview(monday, { ...written, ...p } as WeeklyReview);

  const records = weekRecords(state).filter((r) => r !== null);
  const lastWeek = weekKeys(addDays(monday, -7))
    .map((k) => recordFor(state, k))
    .filter((r) => r !== null);
  const focusHours = (list: typeof records) => list.reduce((s, r) => s + r.focusMinutes, 0) / 60;
  const habitsKept = (list: typeof records) =>
    Math.round(
      (list.reduce((s, r) => s + r.habitsDone.length, 0) / Math.max(1, state.habits.length * 7)) * 100
    );
  const versus = (now: number, before: number, label: string) =>
    lastWeek.length === 0
      ? "this week so far"
      : `${now > before ? "▲" : now < before ? "▼" : "="} vs ${label} last week`;
  const tasksDone = records.reduce((s, r) => s + r.tasks.length, 0);
  const tasksTotal = tasksDone + state.tasks.filter((t) => !t.done).length;
  const focus = focusHours(records);
  const habitsKeptPct = habitsKept(records);
  const walked = records.filter((r) => r.steps > 0);
  const slept = records.flatMap((r) =>
    r.sleepBedMin === null || r.sleepWakeMin === null ? [] : [(r.sleepWakeMin - r.sleepBedMin + 1440) % 1440]
  );
  const spent = records.reduce((s, r) => s + r.expenses.reduce((t, e) => t + e.amount, 0), 0);
  const average = (values: number[]) => values.reduce((s, v) => s + v, 0) / values.length;

  // The habit with the most days first; equal ones keep their order
  const daysSoFar = weekdayIndex(todayKey) + 1;
  const ranked = state.habits
    .map((habit) => ({ habit, kept: habit.days.slice(0, daysSoFar).filter(Boolean).length }))
    .sort((a, b) => b.kept - a.kept);
  const best = ranked[0]?.kept ?? 0;
  const worst = ranked[ranked.length - 1]?.kept ?? 0;

  const subtitles = [
    `Week ${weekNo} · Monday ${fromKey(monday).getDate()} to today`,
    "What stuck, and what slipped",
    "The good bits worth keeping",
    "Tick what moved",
    "What would make it feel calm and successful",
  ];

  const finish = (e: React.MouseEvent) => {
    // Nothing typed: a guest's week still counts as reviewed. An account's is left alone,
    // since another device may have written this week and not been heard from yet
    if (!written && mode === "guest") saveWeeklyReview(monday, review);
    // An account's untouched week is not saved, so it is not called reviewed either
    triggerBurst(e, written || mode === "guest" ? "Week reviewed!" : "Week wrapped!", 880, 30);
    setDone(true);
  };

  return createPortal(
    <div
      data-theme={state.theme}
      className="dl fixed inset-0 z-[100] flex items-center justify-center p-3 pt-[calc(12px+env(safe-area-inset-top))] pb-[calc(12px+env(safe-area-inset-bottom))] sm:p-6"
      style={{ backgroundColor: "transparent" }}
    >
      <button
        type="button"
        aria-label="Close weekly review"
        onClick={close}
        className="absolute inset-0 bg-[#0e1530]/55 backdrop-blur-sm"
      />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label="Weekly review"
        className="relative z-10 flex max-h-full w-full max-w-[760px] flex-col overflow-hidden rounded-[28px] border border-[var(--dl-line)] bg-[var(--dl-surface)] shadow-2xl anim-in"
      >
        {/* Vibrant Gradient Header */}
        <div
          className="relative shrink-0 overflow-hidden px-6 pt-5 pb-5 text-white"
          style={{
            background: "linear-gradient(120deg, #3b58f2 0%, #8659f5 52%, #ef6ab4 100%)",
          }}
        >
          <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-white/15" />
          <div className="relative flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-white/90">
                <Sparkles className="h-3.5 w-3.5" />
                WEEKLY REVIEW · {done ? "DONE" : `STEP ${step + 1} OF ${STEPS.length}`}
              </div>
              {/* Focus starts here, not on a button: a space typed early would press it */}
              <h2 tabIndex={-1} data-autofocus className="dl-font-display text-[36px] sm:text-[42px] leading-tight mt-1 outline-none">
                {done ? `Week ${weekNo}, wrapped.` : TITLES[step]}
              </h2>
              <p className="text-[13px] text-white/85">{done ? (state.weeklyReviews[monday] ? "Saved." : `Nothing written this time. Week ${weekNo} isn't marked as reviewed.`) : subtitles[step]}</p>
            </div>
            <button
              type="button"
              onClick={close}
              aria-label="Close"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/20 text-white hover:bg-white/30 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Step bars */}
          {!done && (
          <div className="relative mt-5 grid grid-cols-5 gap-2">
            {STEPS.map((label, idx) => (
              <button
                key={label}
                type="button"
                onClick={() => setStep(idx)}
                className="text-left cursor-pointer group"
              >
                <div className="h-1 w-full rounded-full bg-white/30 overflow-hidden">
                  {/* Not bg-white: the dark theme repaints that one */}
                  <div
                    className="h-full bg-[#fff] transition-all duration-300"
                    style={{ width: idx <= step ? "100%" : "0%" }}
                  />
                </div>
                <span
                  className={`mt-1.5 block text-[11px] font-semibold ${
                    idx === step ? "text-white" : "text-white/65 group-hover:text-white/90"
                  }`}
                >
                  {label}
                </span>
              </button>
            ))}
          </div>
          )}
        </div>

        {/* Body: scrolls when the screen is too short, from the top at every step */}
        <div key={done ? "done" : step} className="min-h-0 overflow-y-auto">
          <div className="p-6 min-h-[260px]">
            {done && (
              <dl className="anim-in grid grid-cols-3 gap-2">
                {[
                  { label: "Tasks", value: `${tasksDone}/${tasksTotal}` },
                  { label: "Focus", value: `${focus.toFixed(1)}h` },
                  { label: "Habits", value: `${habitsKeptPct}%` },
                ].map((m) => (
                  <div key={m.label} className="rounded-2xl bg-[var(--dl-surface-2)] p-3">
                    <dt className="text-[11.5px] font-semibold text-[var(--dl-ink-3)]">{m.label}</dt>
                    <dd className="dl-font-display text-[24px] leading-tight text-[var(--dl-ink)]">{m.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {!done && step === 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                {[
                  { label: "Tasks done", value: `${tasksDone}/${tasksTotal}`, sub: tasksTotal ? `${Math.round((tasksDone / tasksTotal) * 100)}% of the list` : "nothing listed", icon: CheckCircle2, bg: "var(--dl-soft-violet)", c: "var(--dl-tone-violet)" },
                  { label: "Focus", value: `${focus.toFixed(1)}h`, sub: versus(focus, focusHours(lastWeek), `${focusHours(lastWeek).toFixed(1)}h`), icon: Timer, bg: "var(--dl-soft-green)", c: "var(--dl-mint)" },
                  { label: "Habits kept", value: `${habitsKeptPct}%`, sub: versus(habitsKeptPct, habitsKept(lastWeek), `${habitsKept(lastWeek)}%`), icon: Flame, bg: "var(--dl-soft-coral)", c: "var(--dl-coral)" },
                  { label: "Steps a day", value: walked.length ? String(Math.round(average(walked.map((r) => r.steps)))) : "—", sub: `goal ${state.stepsGoal.toLocaleString("en-US")}`, icon: Footprints, bg: "var(--dl-soft-sky)", c: "var(--dl-sky)" },
                  { label: "Sleep", value: slept.length ? `${(average(slept) / 60).toFixed(1)}h` : "—", sub: "average a night", icon: Moon, bg: "var(--dl-surface-2)", c: "var(--dl-ink-2)" },
                  { label: "Spent", value: formatMoney(spent, { round: true }), sub: "this week so far", icon: Wallet, bg: "var(--dl-soft-sun)", c: "var(--dl-amber)" },
                ].map((stat) => {
                  const Icon = stat.icon;
                  return (
                    <div
                      key={stat.label}
                      className="rounded-2xl border border-[var(--dl-line)] bg-[var(--dl-surface)] p-4"
                    >
                      <span
                        className="flex h-8 w-8 items-center justify-center rounded-xl mb-3"
                        style={{ background: stat.bg, color: stat.c }}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="text-[11.5px] text-[var(--dl-ink-2)]">{stat.label}</div>
                      <div className="dl-font-display text-[30px] leading-tight text-[var(--dl-ink)] mt-0.5">
                        {stat.value}
                      </div>
                      <div className="text-[11px] text-[var(--dl-ink-3)] mt-0.5">{stat.sub}</div>
                    </div>
                  );
                })}
              </div>
            )}

            {!done && step === 1 && (
              <div className="divide-y divide-[var(--dl-line)]">
                {ranked.map(({ habit: h, kept }, rank) => {
                  const badge =
                    rank === 0 && best > 0 ? "Best" : rank === ranked.length - 1 && worst < best ? "Needs love" : null;
                  return (
                    <div key={h.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--dl-ink)]">
                          {h.name}
                          {badge && (
                            <span className={`dl-chip ${badge === "Best" ? "dl-chip-amber" : "dl-chip-grey"}`}>{badge}</span>
                          )}
                        </div>
                        <div className="text-[12px] text-[var(--dl-ink-3)]">
                          {kept} of {daysSoFar} {daysSoFar === 1 ? "day" : "days"} · {h.streak}-day streak
                        </div>
                      </div>
                      <div
                        className="flex gap-1"
                        role="img"
                        aria-label={`Done on ${WEEKDAY_SHORT.filter((_, i) => h.days[i]).join(", ") || "no day"}`}
                      >
                        {h.days.map((on, i) => (
                          <span
                            key={i}
                            aria-hidden="true"
                            className="flex h-6 w-6 items-center justify-center rounded-[7px] text-[10px] font-bold"
                            style={{
                              background: on
                                ? h.tone === "ink" ? "var(--dl-slate)" : `var(--dl-tone-${h.tone})`
                                : "var(--dl-surface-2)",
                              color: on ? "var(--dl-on-tone)" : "var(--dl-ink-3)",
                            }}
                          >
                            {WEEKDAY_SHORT[i][0]}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {!done && step === 2 && (
              <div className="space-y-3">
                <p className="text-[13.5px] text-[var(--dl-ink-2)]">
                  Write down one win or small moment from Week {weekNo} worth keeping.
                </p>
                <textarea
                  rows={5}
                  value={review.highlight}
                  onChange={(e) => patchReview({ highlight: e.target.value })}
                  aria-label="Highlight of the week"
                  placeholder="Opening the pitch deck with the customer quote clicked everything into place…"
                  className="w-full rounded-2xl border border-[var(--dl-line)] bg-[var(--dl-surface-2)] p-4 text-[14px] text-[var(--dl-ink)] outline-none focus:border-[var(--dl-primary)]"
                />
              </div>
            )}

            {!done && step === 3 && (
              <div className="space-y-3">
                {state.goals.map((g) => {
                  const nextMs = g.milestones.find((m) => !m.done);
                  const pct = Math.round(
                    (g.milestones.filter((m) => m.done).length / Math.max(1, g.milestones.length)) *
                      100
                  );
                  return (
                    <div
                      key={g.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--dl-line)] bg-[var(--dl-surface-2)]/60 p-4"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Target className="h-4 w-4 text-[var(--dl-primary)] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-semibold text-[var(--dl-ink)] truncate">
                            {g.title} ({pct}%)
                          </div>
                          <div className="text-[11.5px] text-[var(--dl-ink-3)] truncate">
                            {nextMs ? `Next: ${nextMs.text}` : "All milestones done!"}
                          </div>
                        </div>
                      </div>
                      {nextMs && (
                        <button
                          type="button"
                          onClick={() => toggleMilestone(g.id, nextMs.id)}
                          className="dl-btn-ghost inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-[11.5px] font-semibold cursor-pointer"
                        >
                          <Check className="h-3 w-3" />
                          Tick next
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {!done && step === 4 && (
              <div className="space-y-3">
                <p className="text-[13.5px] text-[var(--dl-ink-2)]">
                  What would make next week feel calm and successful?
                </p>
                <textarea
                  rows={5}
                  value={review.nextFocus}
                  onChange={(e) => patchReview({ nextFocus: e.target.value })}
                  aria-label="Focus for next week"
                  placeholder="Finish Chapter 3, book the Goa flights, and keep mornings screen-free until 08:30."
                  className="w-full rounded-2xl border border-[var(--dl-line)] bg-[var(--dl-surface-2)] p-4 text-[14px] text-[var(--dl-ink)] outline-none focus:border-[var(--dl-primary)]"
                />
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[var(--dl-line)] px-6 py-4 bg-[var(--dl-surface-2)]/40">
          {done ? (
            <>
              <p className="text-[12px] text-[var(--dl-ink-3)]">See past reviews on the Plans page.</p>
              <button
                key="close"
                ref={doneRef}
                type="button"
                onClick={close}
                className="dl-btn-primary inline-flex shrink-0 items-center rounded-full px-5 py-2 text-[13px] font-semibold cursor-pointer shadow-sm"
              >
                Close
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={step === 0}
                onClick={() => setStep((s) => Math.max(0, s - 1))}
                className="dl-btn-ghost inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-semibold disabled:opacity-40 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </button>

              <button
                type="button"
                onClick={(e) => {
                  if (step < STEPS.length - 1) setStep((s) => s + 1);
                  else finish(e);
                }}
                className="dl-btn-primary inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-[13px] font-semibold cursor-pointer shadow-sm"
              >
                {step < STEPS.length - 1 ? "Next" : "Finish review"}
                {step < STEPS.length - 1 ? <ArrowRight className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
