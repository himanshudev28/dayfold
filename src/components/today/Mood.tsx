"use client";

import React from "react";
import { motion } from "framer-motion";
import { ArrowUpRight, Smile } from "lucide-react";
import { triggerBurst } from "@/components/shared/ConfettiBurst";
import { WEEKDAY_SHORT, addDays, weekdayIndex } from "@/lib/dates";
import { recordFor } from "@/lib/day";
import { usePlanner } from "@/lib/store";
import { cardShown, pageShown } from "@/lib/today/cards";
import "./todayCards.css";

const MOOD_TIPS = [
  "Rough days happen. Pick one tiny thing and rest.",
  "Low is okay. A short walk, then the easiest task.",
  "Steady ground. Keep momentum on your top task.",
  "Good energy. Great time for your deep work block.",
  "Bottle this feeling. Ride it into your hardest task.",
];
const MOOD_COLORS = ["#e5486a", "#f08c4a", "#ffc53d", "#3451e8", "#0e9f6e"];

const MOODS = [
  { label: "Rough", color: "#e5486a", bars: 1 },
  { label: "Low", color: "#f08c4a", bars: 2 },
  { label: "Okay", color: "#ffc53d", bars: 3 },
  { label: "Good", color: "#3451e8", bars: 4 },
  { label: "Great", color: "#0e9f6e", bars: 5 },
];

export function Mood() {
  const { state, setMood, setActiveView, todayKey } = usePlanner();
  const moodColor = state.todayMood !== null ? MOOD_COLORS[state.todayMood] : null;
  if (!cardShown(state, "mood")) return null;
  return (
    <div
      data-testid="mood-card"
      className="dl-card relative isolate overflow-hidden p-5 md:p-6 flex flex-col justify-between lg:only:col-span-full"
      style={
        moodColor
          ? { borderColor: `color-mix(in srgb, ${moodColor} 45%, var(--dl-line))` }
          : undefined
      }
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--dl-soft-coral)] text-[var(--dl-coral)]">
              <Smile className="h-[18px] w-[18px]" />
            </span>
            <div>
              <h2 className="dl-label">How are you today?</h2>
              <p className="text-[13px] text-[var(--dl-ink-2)]">
                <span key={state.todayMood ?? "none"} className="anim-in block">
                  {state.todayMood !== null
                    ? MOOD_TIPS[state.todayMood]
                    : "One tap. It shapes the tip you get back."}
                </span>
              </p>
            </div>
          </div>
          {pageShown(state, "journal") && (
          <a
            href="#journal"
            onClick={(e) => {
              e.preventDefault();
              setActiveView("journal");
            }}
            className="dl-chip dl-chip-grey shrink-0 gap-0.5 hover:text-[var(--dl-ink)]"
          >
            Journal
            <ArrowUpRight className="h-3 w-3" />
          </a>
          )}
        </div>

        <div
          role="radiogroup"
          aria-label="Today's mood"
          className="mt-5 grid grid-cols-5 gap-1 rounded-2xl bg-[var(--dl-surface-2)] p-1"
          onKeyDown={(e) => {
            const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
            if (!step) return;
            e.preventDefault();
            const radios = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')];
            const next = (radios.indexOf(e.target as HTMLElement) + step + MOODS.length) % MOODS.length;
            radios[next]?.focus();
            setMood(next);
          }}
        >
          {MOODS.map((m, i) => {
            const selected = state.todayMood === i;
            return (
              <button
                key={m.label}
                type="button"
                role="radio"
                aria-checked={selected}
                // One stop for Tab: the picked mood, or the first before any is picked
                tabIndex={selected || (state.todayMood === null && i === 0) ? 0 : -1}
                onClick={(e) => {
                  setMood(i);
                  triggerBurst(e, m.label, 520 + i * 75);
                }}
                className="relative flex h-12 flex-col items-center justify-center gap-1 rounded-xl px-1 transition-colors cursor-pointer"
              >
                {selected && (
                  <motion.span
                    layoutId="dl-mood-pill"
                    transition={{ type: "spring", stiffness: 380, damping: 28 }}
                    className="absolute inset-0 rounded-xl bg-[var(--dl-surface)] shadow-sm border border-[var(--dl-line)]"
                  />
                )}
                <span aria-hidden="true" className="relative flex items-end gap-[2px] h-4">
                  {[1, 2, 3, 4, 5].map((b) => (
                    <span
                      key={b}
                      className="w-[3px] rounded-full"
                      style={{
                        height: `${b * 3}px`,
                        background: b <= m.bars ? m.color : "var(--dl-line)",
                      }}
                    />
                  ))}
                </span>
                <span
                  className={`relative text-[11.5px] leading-4 font-medium ${
                    selected ? "text-[var(--dl-ink)]" : "text-[var(--dl-ink-3)]"
                  }`}
                >
                  {m.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-6">
        <div className="dl-eyebrow mb-2.5">LAST SEVEN DAYS</div>
        <div className="grid grid-cols-7 gap-2">
          {Array.from({ length: 7 }, (_, i) => {
            const key = addDays(todayKey, i - 6);
            const isToday = i === 6;
            const d = isToday ? "Today" : WEEKDAY_SHORT[weekdayIndex(key)];
            const mood = isToday ? state.todayMood : recordFor(state, key)?.mood ?? null;
            return (
              <div key={key} className="flex flex-col items-center gap-1.5">
                <div className="w-full h-14 rounded-xl bg-[var(--dl-surface-2)] flex items-end overflow-hidden">
                  {mood !== null && (
                    <motion.div
                      initial={{ height: 0 }}
                      animate={{ height: `${24 + mood * 18}%` }}
                      transition={{ type: "spring", stiffness: 280, damping: 26 }}
                      className="w-full rounded-xl transition-colors duration-500"
                      style={{ backgroundColor: MOOD_COLORS[mood] }}
                    />
                  )}
                </div>
                <span
                  className={`text-[11px] font-semibold ${
                    isToday ? "text-[var(--dl-primary)]" : "text-[var(--dl-ink-3)]"
                  }`}
                >
                  {d}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Mood tint: gradients can't transition, so fade a flat colour behind a gradient mask */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 transition-[background-color,opacity] duration-500"
        style={{
          backgroundColor: moodColor ?? "transparent",
          opacity: moodColor ? 0.16 : 0,
          maskImage: "linear-gradient(160deg, #000 0%, transparent 78%)",
          WebkitMaskImage: "linear-gradient(160deg, #000 0%, transparent 78%)",
        }}
      />
    </div>
  );
}
