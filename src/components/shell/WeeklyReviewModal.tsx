"use client";

import React, { useEffect, useState } from "react";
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
import { usePlanner } from "@/lib/store";

interface WeeklyReviewModalProps {
  open: boolean;
  onClose: () => void;
}

const STEPS = ["Numbers", "Habits", "Highlights", "Goals", "Next week"];

export function WeeklyReviewModal({ open, onClose }: WeeklyReviewModalProps) {
  const { state, toggleMilestone } = usePlanner();
  const [step, setStep] = useState(0);
  const [highlight, setHighlight] = useState("");
  const [nextFocus, setNextFocus] = useState("");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || !mounted) return null;

  const habitsKeptPct = Math.round(
    (state.habits.reduce((acc, h) => acc + h.days.filter(Boolean).length, 0) /
      (state.habits.length * 7)) *
      100
  );

  return createPortal(
    <div
      data-theme={state.theme}
      className="dl fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6"
      style={{ backgroundColor: "transparent" }}
    >
      <button
        type="button"
        aria-label="Close weekly review"
        onClick={onClose}
        className="absolute inset-0 bg-[#0e1530]/55 backdrop-blur-sm"
      />
      <div className="relative z-10 w-full max-w-[700px] overflow-hidden rounded-[26px] border border-[var(--dl-line)] bg-[var(--dl-surface)] shadow-2xl anim-in">
        {/* Vibrant Gradient Header */}
        <div
          className="relative overflow-hidden px-6 pt-5 pb-5 text-white"
          style={{
            background: "linear-gradient(120deg, #3b58f2 0%, #8659f5 52%, #ef6ab4 100%)",
          }}
        >
          <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-white/15" />
          <div className="relative flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-white/90">
                <Sparkles className="h-3.5 w-3.5" />
                WEEKLY REVIEW · STEP {step + 1} OF {STEPS.length}
              </div>
              <h2 className="dl-font-display text-[36px] sm:text-[42px] leading-tight mt-1">
                {step === 0
                  ? "Your week in numbers"
                  : step === 1
                  ? "Habits that stuck"
                  : step === 2
                  ? "Moments to keep"
                  : step === 3
                  ? "Goals check-in"
                  : "Set next week's tone"}
              </h2>
              <p className="text-[13px] text-white/85">Week 52 · Monday 21 to today</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/20 text-white hover:bg-white/30 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Step bars */}
          <div className="relative mt-5 grid grid-cols-5 gap-2">
            {STEPS.map((label, idx) => (
              <button
                key={label}
                type="button"
                onClick={() => setStep(idx)}
                className="text-left cursor-pointer group"
              >
                <div className="h-1 w-full rounded-full bg-white/30 overflow-hidden">
                  <div
                    className="h-full bg-white transition-all duration-300"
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
        </div>

        {/* Body */}
        <div className="p-6 min-h-[260px]">
          {step === 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
              {[
                { label: "Tasks done", value: "16/27", sub: "63% of the list", icon: CheckCircle2, bg: "var(--dl-soft-violet)", c: "var(--dl-tone-violet)" },
                { label: "Focus", value: "17.4h", sub: "▼ vs 19.5h last week", icon: Timer, bg: "var(--dl-soft-green)", c: "var(--dl-mint)" },
                { label: "Habits kept", value: `${habitsKeptPct}%`, sub: "▼ vs 71% last week", icon: Flame, bg: "var(--dl-soft-coral)", c: "var(--dl-coral)" },
                { label: "Steps a day", value: "5285", sub: "goal 8,000", icon: Footprints, bg: "var(--dl-soft-sky)", c: "var(--dl-sky)" },
                { label: "Sleep", value: "6.6h", sub: "average a night", icon: Moon, bg: "var(--dl-surface-2)", c: "var(--dl-ink-2)" },
                { label: "Spent", value: "$277", sub: "this week so far", icon: Wallet, bg: "var(--dl-soft-sun)", c: "var(--dl-amber)" },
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

          {step === 1 && (
            <div className="space-y-3">
              {state.habits.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between rounded-2xl border border-[var(--dl-line)] bg-[var(--dl-surface-2)]/60 px-4 py-3"
                >
                  <div>
                    <div className="text-[13.5px] font-semibold text-[var(--dl-ink)]">{h.name}</div>
                    <div className="text-[11.5px] text-[var(--dl-ink-3)]">
                      {h.days.filter(Boolean).length} of 7 days · 🔥 {h.streak}d streak
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    {h.days.map((on, i) => (
                      <span
                        key={i}
                        className="h-3.5 w-3.5 rounded-full"
                        style={{ background: on ? "var(--dl-mint)" : "var(--dl-line)" }}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <p className="text-[13.5px] text-[var(--dl-ink-2)]">
                Write down one win or small moment from Week 52 worth keeping.
              </p>
              <textarea
                rows={5}
                value={highlight}
                onChange={(e) => setHighlight(e.target.value)}
                placeholder="Opening the pitch deck with the customer quote clicked everything into place…"
                className="w-full rounded-2xl border border-[var(--dl-line)] bg-[var(--dl-surface-2)] p-4 text-[14px] text-[var(--dl-ink)] outline-none focus:border-[var(--dl-primary)]"
              />
            </div>
          )}

          {step === 3 && (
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

          {step === 4 && (
            <div className="space-y-3">
              <p className="text-[13.5px] text-[var(--dl-ink-2)]">
                What would make next week feel calm and successful?
              </p>
              <textarea
                rows={5}
                value={nextFocus}
                onChange={(e) => setNextFocus(e.target.value)}
                placeholder="Finish Chapter 3, book the Goa flights, and keep mornings screen-free until 08:30."
                className="w-full rounded-2xl border border-[var(--dl-line)] bg-[var(--dl-surface-2)] p-4 text-[14px] text-[var(--dl-ink)] outline-none focus:border-[var(--dl-primary)]"
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[var(--dl-line)] px-6 py-4 bg-[var(--dl-surface-2)]/40">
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
            onClick={() => {
              if (step < STEPS.length - 1) setStep((s) => s + 1);
              else {
                setStep(0);
                onClose();
              }
            }}
            className="dl-btn-primary inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-[13px] font-semibold cursor-pointer shadow-sm"
          >
            {step < STEPS.length - 1 ? "Next" : "Finish review"}
            {step < STEPS.length - 1 ? <ArrowRight className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
