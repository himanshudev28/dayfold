"use client";

import React from "react";
import { motion } from "framer-motion";
import { BookOpen, Check, Droplets, Flame, Footprints, Moon, Plus, Wind } from "lucide-react";
import { triggerBurst } from "@/components/shared/ConfettiBurst";
import { formatDayMonth, formatWeekday, weekKeys, weekdayIndex } from "@/lib/dates";
import { usePlanner } from "@/lib/store";

export function Habits() {
  const { state, toggleHabitDay, toggleHabitToday, todayKey } = usePlanner();
  const todayIdx = weekdayIndex(todayKey);
  const weekDates = weekKeys(todayKey);
  const habitsDoneCount = state.habits.filter((h) => h.days[todayIdx] || h.doneToday).length;
  return (
    <div id="today-habits" className="dl-card @container p-5 md:p-6">
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--dl-soft-coral)] text-[var(--dl-coral)]">
            <Flame className="h-[18px] w-[18px]" />
          </span>
          <div>
            <h2 className="dl-label">Habits</h2>
            <p className="text-[13px] text-[var(--dl-ink-2)]">
              {habitsDoneCount} of {state.habits.length} done today · tap a habit to tick it
            </p>
          </div>
        </div>
        <span className="text-[13px] font-bold text-[var(--dl-ink)] tabular-nums">
          {habitsDoneCount}/{state.habits.length}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-1 @min-[27.5rem]:grid-cols-2 gap-3">
        {state.habits.map((h) => {
          const Icon =
            h.icon === "water"
              ? Droplets
              : h.icon === "read"
              ? BookOpen
              : h.icon === "move"
              ? Footprints
              : h.icon === "breathe"
              ? Wind
              : h.icon === "sleep"
              ? Moon
              : Plus;
          // The theme's tone: softer on dark, with a dark mark on it
          const tone = `var(--dl-tone-${h.tone})`;
          const dayLetters = ["M", "T", "W", "T", "F", "S", "S"];
          const isDoneToday = Boolean(h.days[todayIdx] || h.doneToday);
          return (
            <motion.div
              key={h.id}
              whileTap={{ scale: 0.985 }}
              onClick={(e) => {
                const nextOn = !isDoneToday;
                toggleHabitToday(h.id);
                if (nextOn) triggerBurst(e, `🔥 ${h.streak + 1}d streak!`, 780);
              }}
              className="dl-habit flex min-w-0 cursor-pointer items-center gap-2.5 rounded-2xl border px-3 py-3.5 hover:-translate-y-0.5 hover:shadow-sm"
              style={{
                background: isDoneToday
                  ? `var(--dl-soft-${h.tone})`
                  : "var(--dl-surface)",
                borderColor: isDoneToday
                  ? `color-mix(in srgb, ${tone} 45%, transparent)`
                  : "var(--dl-line)",
              }}
            >
              <span
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] transition-colors"
                style={{
                  background: isDoneToday ? tone : `var(--dl-soft-${h.tone})`,
                  color: isDoneToday ? "var(--dl-on-tone)" : tone,
                }}
              >
                {isDoneToday ? <Check className="h-5 w-5" strokeWidth={3} /> : <Icon className="h-5 w-5" />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1.5">
                  <div className="truncate text-[14.5px] leading-[19px] font-semibold text-[var(--dl-ink)]">
                    {h.name}
                  </div>
                  <span className="shrink-0 text-[11.5px] font-semibold" style={{ color: tone }}>
                    {h.isNew ? "New" : `🔥 ${h.streak}d`}
                  </span>
                </div>
                <div className="truncate text-[12px] leading-[18px] text-[var(--dl-ink-3)]">{h.target}</div>
                <div className="mt-1.5 flex items-center gap-[3px]" onClick={(e) => e.stopPropagation()}>
                  {dayLetters.map((letter, idx) => {
                    const on = h.days[idx];
                    const date = weekDates[idx];
                    const today = idx === todayIdx;
                    return (
                      <button
                        key={idx}
                        type="button"
                        aria-label={`${h.name}, ${formatWeekday(date)} ${formatDayMonth(date)}`}
                        aria-pressed={on}
                        disabled={idx > todayIdx}
                        onClick={() => toggleHabitDay(h.id, idx)}
                        // The ::before widens what a finger or pointer can hit
                        className={`relative flex h-4 flex-1 cursor-pointer items-center justify-center rounded-[5px] text-[8.5px] font-bold transition-colors before:absolute before:-inset-x-px before:-inset-y-1.5 disabled:cursor-default sm:w-4 sm:flex-none ${
                          on ? "" : today ? "" : "bg-[var(--dl-track)] text-[var(--dl-ink-3)]"
                        }`}
                        style={{
                          ...(on ? { background: tone, color: "var(--dl-on-tone)" } : today ? { color: tone } : {}),
                          // Today keeps a ring, ticked or not
                          ...(today ? { boxShadow: on ? `0 0 0 1px var(--dl-surface), 0 0 0 2.5px ${tone}` : `inset 0 0 0 1.5px ${tone}` } : {}),
                        }}
                      >
                        {letter}
                      </button>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
