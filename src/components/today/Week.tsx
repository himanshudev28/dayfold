"use client";

import React, { useState } from "react";
import { Calendar } from "lucide-react";
import { WEEKDAY_SHORT, fromKey, weekKeys, weekdayIndex } from "@/lib/dates";
import { weekRecords } from "@/lib/day";
import { usePlanner } from "@/lib/store";
import { cardShown } from "@/lib/today/cards";
import "./todayCards.css";

/** "This week": the focus hours of each day. */
export function Week() {
  const { state, todayKey } = usePlanner();
  // The day of the week picked in "This week", if any
  const [pickedDay, setPickedDay] = useState<number | null>(null);

  // One bar per day of this week, from the day records
  const todayIdx = weekdayIndex(todayKey);
  const records = weekRecords(state);
  const weekDates = weekKeys(todayKey);
  const weekFocus = weekDates.map((key, i) => ({
    day: WEEKDAY_SHORT[i],
    date: fromKey(key).getDate(),
    hours: (records[i]?.focusMinutes ?? 0) / 60,
    active: i === todayIdx,
  }));
  const weekFocusTotal = weekFocus.reduce((sum, d) => sum + d.hours, 0);
  // Average over the days that have a record, not days that were never opened
  const daysSoFar = Math.max(1, records.slice(0, todayIdx + 1).filter(Boolean).length);

  const weekScale = Math.max(6, ...weekFocus.map((d) => d.hours));
  const weekAverage = weekFocusTotal / daysSoFar;
  const picked = pickedDay === null ? null : weekFocus[pickedDay];
  if (!cardShown(state, "week")) return null;
  return (
    <div className="dl-card p-5 md:p-6 flex flex-col justify-between lg:only:col-span-full">
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--dl-soft-sky)] text-[var(--dl-sky)]">
          <Calendar className="h-[18px] w-[18px]" />
        </span>
        <div>
          <h2 className="dl-label">This week</h2>
          <p aria-live="polite" className="text-[13px] text-[var(--dl-ink-2)]">
            {picked
              ? `${picked.day} · ${picked.hours.toFixed(1)}h of focus`
              : `${weekFocusTotal.toFixed(1)}h of focus · ${weekAverage.toFixed(1)}h a day`}
          </p>
        </div>
      </div>

      <div
        className="relative mt-5 grid grid-cols-7 gap-2"
        // A finger "leaves" as it lifts, so only a mouse clears the pick this way
        onPointerLeave={(e) => e.pointerType === "mouse" && setPickedDay(null)}
        onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setPickedDay(null)}
      >
        {weekFocus.map((bar, i) => {
          const chosen = pickedDay === i;
          return (
            <button
              key={bar.day}
              type="button"
              aria-pressed={chosen}
              aria-label={`${bar.day} ${bar.date}: ${bar.hours.toFixed(1)}h of focus`}
              onClick={() => setPickedDay(chosen ? null : i)}
              className="flex min-w-0 cursor-pointer flex-col items-center rounded-xl"
            >
              <span className="flex h-[147px] w-full items-end overflow-hidden rounded-xl bg-[var(--dl-surface-2)]">
                <span
                  className="dl-bar-rise block w-full rounded-xl transition-[height,background-color] duration-300"
                  style={{
                    // A day with nothing keeps a stub
                    height: bar.hours > 0 ? `${Math.max(3, (bar.hours / weekScale) * 100)}%` : "3%",
                    background:
                      bar.hours <= 0
                        ? "var(--dl-line)"
                        : bar.active
                        ? chosen ? "var(--dl-primary-2)" : "var(--dl-primary)"
                        : chosen ? "var(--dl-tone-sky)" : "color-mix(in srgb, var(--dl-tone-sky) 50%, var(--dl-surface))",
                  }}
                />
              </span>
              <span
                className={`mt-2 text-[11px] font-semibold ${
                  bar.active ? "text-[var(--dl-primary)]" : "text-[var(--dl-ink-3)]"
                }`}
              >
                {bar.day}
              </span>
              <span
                className={`mt-1 flex h-6 w-6 items-center justify-center rounded-full text-[11.5px] font-semibold ${
                  bar.active ? "" : "text-[var(--dl-ink-2)]"
                }`}
                style={bar.active ? { background: "var(--dl-fill)", color: "var(--dl-on-fill)" } : undefined}
              >
                {bar.date}
              </span>
            </button>
          );
        })}
        {weekAverage > 0 && (
          <span
            aria-hidden="true"
            data-testid="week-average"
            className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[var(--dl-line-2)]"
            style={{ top: 147 * (1 - Math.min(1, weekAverage / weekScale)) }}
          />
        )}
      </div>
    </div>
  );
}
