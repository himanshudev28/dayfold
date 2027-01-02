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
  Timer,
  Wallet,
  X,
} from "lucide-react";
import { WEEKDAY_SHORT, addDays, diffDays, fromKey, weekKeys, weekStart, weekdayIndex } from "@/lib/dates";
import { recordFor, weekRecords } from "@/lib/day";
import { formatMoney } from "@/lib/money";
import {
  MOODS,
  differs,
  discardWritten,
  focusOf,
  priorityTasks,
  slotsOf,
  suggestions,
  toggleLine,
  weekLines,
  weekMoods,
  writeReview,
} from "@/lib/review/week";
import { usePlanner } from "@/lib/store";
import type { WeeklyReview } from "@/lib/types";
import { triggerBurst } from "@/components/shared/ConfettiBurst";
import { DoneScreen } from "@/components/review/DoneScreen";
import { GoalsStep } from "@/components/review/GoalsStep";
import { HighlightsStep } from "@/components/review/HighlightsStep";
import { NextWeekStep } from "@/components/review/NextWeekStep";
import "@/components/review/review.css";
import { useDialog } from "./useDialog";

interface WeeklyReviewModalProps {
  open: boolean;
  onClose: () => void;
}

const STEPS = ["Numbers", "Habits", "Highlights", "Goals", "Next week"];
const TITLES = ["Your week in numbers", "Habits", "Highlights", "Goals", "Plan next week"];

/** What this sitting has written, so that it can be taken back. */
interface Sitting {
  monday: string;
  before: Partial<WeeklyReview> | undefined;
  mine: Partial<WeeklyReview>;
  typed: Set<keyof WeeklyReview>;
}

export function WeeklyReviewModal({ open, onClose }: WeeklyReviewModalProps) {
  const { state, todayKey, toggleMilestone, change, showToast, mode } = usePlanner();
  const [step, setStep] = useState(0);
  const [mounted, setMounted] = useState(false);
  const [done, setDone] = useState(false);
  const [note, setNote] = useState("");
  const [asking, setAsking] = useState(false);
  const [addToToday, setAddToToday] = useState(true);
  const [deferred, setDeferred] = useState<ReadonlySet<string>>(new Set<string>());
  const from = useRef(16);
  const sitting = useRef<Sitting | null>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const askedFrom = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!asking) return;
    keepRef.current?.focus();
  }, [asking]);

  const monday = weekStart(todayKey);

  // A new week starts at the beginning, with nothing put off
  const shownWeek = useRef(monday);
  useEffect(() => {
    if (shownWeek.current === monday) return;
    shownWeek.current = monday;
    sitting.current = null;
    setStep(0);
    setDone(false);
    setAsking(false);
    setDeferred(new Set<string>());
  }, [monday]);

  const unsaved = () => {
    const s = sitting.current;
    return !!s && s.monday === monday && [...s.typed].some((k) => differs(s.mine[k], s.before?.[k]));
  };

  /** A finished review starts from the beginning next time; a half-done one stays where it was. */
  const leave = () => {
    if (done) {
      setDone(false);
      setStep(0);
    }
    sitting.current = null;
    setAsking(false);
    onClose();
  };

  const keepWriting = () => {
    setAsking(false);
    const back = askedFrom.current;
    (back?.isConnected ? back : headingRef.current)?.focus();
  };

  const close = () => {
    if (asking) keepWriting();
    else if (!done && unsaved()) {
      askedFrom.current = document.activeElement as HTMLElement | null;
      setAsking(true);
    } else leave();
  };

  const discard = () => {
    const s = sitting.current;
    if (s) change((p) => discardWritten(p, s.monday, s.before, s.mine));
    leave();
  };

  const ref = useDialog<HTMLDivElement>(open && mounted, close, done ? "done" : String(step));

  if (!open || !mounted) return null;

  // ISO week number: the week belongs to the year that holds its Thursday
  const thursday = addDays(monday, 3);
  const weekNo = Math.floor(diffDays(`${thursday.slice(0, 4)}-01-01`, thursday) / 7) + 1;
  const written: Partial<WeeklyReview> | undefined = state.weeklyReviews[monday];
  const slots = slotsOf(written);

  // Each change is saved as it is made, and only the keys that were touched
  const patchReview = (p: Partial<WeeklyReview>, typed?: keyof WeeklyReview) => {
    if (sitting.current?.monday !== monday) sitting.current = { monday, before: written, mine: {}, typed: new Set() };
    Object.assign(sitting.current.mine, p);
    if (typed) sitting.current.typed.add(typed);
    change((s) => writeReview(s, monday, p));
  };

  const setSlot = (index: number, text: string, typed: boolean) => {
    const priorities = slots.map((s, i) => (i === index ? text : s));
    patchReview({ priorities, nextFocus: focusOf(priorities) }, typed ? "priorities" : undefined);
  };

  const go = (to: number) => {
    from.current = to < step ? -16 : 16;
    setStep(to);
  };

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
  const moods = weekMoods(state);
  const felt = moods.filter((m) => m !== null);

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
    "Three things, and a word to hold them",
  ];

  const finish = (e: React.MouseEvent) => {
    // Nothing typed: a guest's week still counts as reviewed. An account's is left alone,
    // since another device may have written this week and not been heard from yet
    if (!written && mode === "guest") change((s) => writeReview(s, monday, { highlight: "", nextFocus: "" }));
    let said = "";
    // What the slots show, so an old one-line focus counts too
    const chosen = slots;
    if (addToToday && focusOf(chosen)) {
      const nextMonday = addDays(monday, 7);
      const plan = priorityTasks(state, nextMonday, chosen);
      const count = chosen.filter((p) => p.trim()).length;
      const where = plan.added && !plan.starred ? "for Monday" : "on your list";
      said = `Your ${count === 1 ? "priority is" : count === 2 ? "two are" : "three are"} starred ${where}.`;
      if (plan.added || plan.starred) {
        change((s) => priorityTasks(s, nextMonday, chosen).state);
        showToast({
          title: "Next week is set",
          subtitle: `${plan.added + plan.starred} starred ${where}`,
          tone: "green",
          icon: "check",
          action: { label: "Undo", run: () => change(plan.undo) },
        });
      }
    }
    setNote(said);
    // An account's untouched week is not saved, so it is not called reviewed either
    triggerBurst(e, written || mode === "guest" ? "Week reviewed!" : "Week wrapped!", 880, 30);
    sitting.current = null;
    setAsking(false);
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
              <h2 ref={headingRef} tabIndex={-1} data-autofocus className="dl-font-display text-[32px] sm:text-[42px] leading-tight mt-1 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[#fff]">
                {done ? `Week ${weekNo}, wrapped.` : TITLES[step]}
              </h2>
              <p className="text-[13px] text-white/85">{done ? (state.weeklyReviews[monday] ? "Saved." : `Nothing written this time. Week ${weekNo} isn't marked as reviewed.`) : subtitles[step]}</p>
            </div>
            <button
              type="button"
              onClick={close}
              aria-label="Close"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/20 text-white hover:bg-white/30 cursor-pointer sm:h-8 sm:w-8"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Step bars */}
          {!done && (
          <div className="relative mt-3 grid grid-cols-5 gap-2">
            {STEPS.map((label, idx) => (
              <button
                key={label}
                type="button"
                onClick={() => go(idx)}
                aria-current={idx === step ? "step" : undefined}
                className="min-h-11 rounded-md text-left cursor-pointer group focus-visible:ring-2 focus-visible:ring-[#fff]"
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
          <div
            className={`min-h-[260px] overflow-x-hidden p-4 sm:p-6${done ? "" : " review-step"}`}
            style={{ "--review-from": `${from.current}px` } as React.CSSProperties}
          >
            {done && (
              <DoneScreen
                note={note}
                word={written?.word ?? ""}
                tiles={[
                  { label: "Tasks", value: `${tasksDone}/${tasksTotal}` },
                  { label: "Focus", value: `${focus.toFixed(1)}h` },
                  { label: "Mood", value: felt.length ? MOODS[Math.round(average(felt))] : "—" },
                ]}
              />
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
                {!ranked.length && <p className="text-[13.5px] text-[var(--dl-ink-2)]">No habits yet. Add one on Today.</p>}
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
              <HighlightsStep
                moods={moods}
                lines={weekLines(state)}
                highlight={written?.highlight ?? ""}
                willChange={written?.willChange ?? ""}
                lastWeek={state.weeklyReviews[addDays(monday, -7)]}
                onPick={(line) => patchReview({ highlight: toggleLine(written?.highlight ?? "", line) })}
                onType={(key, text) => patchReview({ [key]: text }, key)}
              />
            )}

            {!done && step === 3 && (
              <GoalsStep
                goals={state.goals}
                deferred={deferred}
                onDone={(goalId, milestoneId, last) => {
                  toggleMilestone(goalId, milestoneId);
                  // The buttons go with the last milestone
                  if (last) headingRef.current?.focus();
                }}
                onDefer={(id) =>
                  setDeferred((was) => {
                    const next = new Set(was);
                    if (!next.delete(id)) next.add(id);
                    return next;
                  })
                }
              />
            )}

            {!done && step === 4 && (
              <NextWeekStep
                slots={slots}
                ideas={suggestions(state, deferred, slots)}
                word={written?.word ?? ""}
                addToToday={addToToday}
                onSlot={setSlot}
                onWord={(word) => patchReview({ word })}
                onAddToToday={setAddToToday}
              />
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[var(--dl-line)] px-4 py-3 sm:px-6 sm:py-4 bg-[var(--dl-surface-2)]/40">
          {asking ? (
            <div role="alert" className="flex w-full flex-wrap items-center justify-end gap-2">
              <p className="mr-auto text-[13px] font-semibold text-[var(--dl-ink)]">Discard what you typed?</p>
              <button
                ref={keepRef}
                key="keep"
                type="button"
                onClick={keepWriting}
                className="dl-btn-ghost inline-flex min-h-11 items-center rounded-full px-4 text-[13px] font-semibold cursor-pointer"
              >
                Keep writing
              </button>
              <button
                type="button"
                onClick={discard}
                className="dl-btn-ghost inline-flex min-h-11 items-center rounded-full px-4 text-[13px] font-semibold text-[var(--dl-coral)] cursor-pointer"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={leave}
                className="dl-btn-primary inline-flex min-h-11 items-center rounded-full px-4 text-[13px] font-semibold cursor-pointer"
              >
                Save and close
              </button>
            </div>
          ) : done ? (
            <>
              <p className="text-[12px] text-[var(--dl-ink-3)]">See past reviews on the Plans page.</p>
              <button
                key="close"
                type="button"
                onClick={close}
                className="dl-btn-primary inline-flex min-h-11 shrink-0 items-center rounded-full px-5 py-2 sm:min-h-9 text-[13px] font-semibold cursor-pointer shadow-sm"
              >
                Close
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={step === 0}
                onClick={() => go(Math.max(0, step - 1))}
                className="dl-btn-ghost inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-semibold disabled:opacity-40 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </button>

              <button
                type="button"
                onClick={(e) => {
                  if (step < STEPS.length - 1) go(step + 1);
                  else finish(e);
                }}
                className={`review-press inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-full px-5 py-2 text-[13px] font-semibold cursor-pointer shadow-sm ${
                  step < STEPS.length - 1 ? "dl-btn-primary" : "bg-[#157a55] text-[#fff] hover:bg-[#116645]"
                }`}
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
