"use client";

import React, { useState } from "react";
import { coveredMinutes, formatClock } from "@/lib/schedule";
import type { ScheduleBlock } from "@/lib/types";
import { DAY_GRADIENT, TRACK_HOURS } from "./DayTimeline";

/** 18 columns, one per hour from 06 to 23, derived from the blocks so it follows every drag. */
export function BusyHours({ blocks, nowMin }: { blocks: ScheduleBlock[]; nowMin: number }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const currentHour = Math.floor(nowMin / 60);
  const hours = Array.from({ length: TRACK_HOURS }, (_, i) => {
    const hour = i + 6;
    const from = hour * 60;
    const overlap = (b: ScheduleBlock) =>
      Math.min(from + 60, b.startMin + b.durationMin) - Math.max(from, b.startMin);
    const main = [...blocks].sort((a, b) => overlap(b) - overlap(a))[0];
    return { hour, busy: coveredMinutes(blocks, from, from + 60), tone: main?.tone ?? "blue" };
  });
  const hoveredHour = hours.find((h) => h.hour === hovered);

  return (
    <div className="mt-4 rounded-2xl border border-[var(--dl-line)] p-3.5">
      <div className="mb-2 flex items-center justify-between text-[11.5px]">
        <span className="font-semibold tracking-[0.12em] uppercase text-[var(--dl-ink-3)]">Busy hours</span>
        <span className="text-[var(--dl-ink-2)] tabular-nums">
          {hoveredHour
            ? `${formatClock(hoveredHour.hour * 60)} · ${hoveredHour.busy}m busy`
            : (
              <>
                <span className="pointer-coarse:hidden">Hover a bar</span>
                <span className="hidden pointer-coarse:inline">Tap a bar</span>
              </>
            )}
        </span>
      </div>
      <div className="flex h-[76px] items-end gap-[3px]" onMouseLeave={() => setHovered(null)}>
        {hours.map(({ hour, busy, tone }) => {
          const isCurrent = hour === currentHour;
          const isHovered = hour === hovered;
          return (
            <div
              key={hour}
              data-hour={hour}
              onMouseEnter={() => setHovered(hour)}
              onClick={() => setHovered(hour)}
              className="flex h-full min-w-0 flex-1 cursor-pointer flex-col items-center justify-end gap-1"
            >
              <div className="relative w-full flex-1 overflow-hidden rounded-md bg-[var(--dl-track)]">
                <div
                  className="absolute inset-x-0 bottom-0 rounded-md transition-[height,opacity] duration-300"
                  style={{
                    height: `${(busy / 60) * 100}%`,
                    background: DAY_GRADIENT[tone],
                    // Hours gone by fade furthest; the current one stands out
                    opacity: hour < currentHour ? 0.45 : isCurrent ? 1 : 0.85,
                  }}
                />
                {(isHovered || isCurrent) && (
                  <span
                    className={`absolute inset-0 rounded-md ring-2 ring-inset ${
                      isHovered ? "ring-[var(--dl-primary)]" : "ring-[var(--dl-coral)]"
                    }`}
                  />
                )}
              </div>
              <span
                className={`text-[9.5px] tabular-nums ${
                  isCurrent
                    ? "font-bold text-[var(--dl-coral)]"
                    : isHovered
                    ? "font-bold text-[var(--dl-primary)]"
                    : "text-[var(--dl-ink-3)]"
                }`}
              >
                {hour % 3 === 0 || isCurrent ? hour : "·"}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
