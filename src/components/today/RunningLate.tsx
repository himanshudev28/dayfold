"use client";

import React, { useEffect, useRef, useState } from "react";
import { pushLater, type Move } from "@/lib/plan/late";
import { formatClock } from "@/lib/schedule";
import type { ScheduleBlock } from "@/lib/types";

const AMOUNTS = [15, 30, 45, 60];

interface Props {
  blocks: ScheduleBlock[];
  events: ScheduleBlock[];
  nowMin: number;
  onApply: (moves: Move[], by: number) => void;
  onClose: () => void;
}

/** How late, what will move from when to when, and a tick to leave any of it where it is. */
export function RunningLate({ blocks, events, nowMin, onApply, onClose }: Props) {
  const [by, setBy] = useState(AMOUNTS[0]);
  const [keep, setKeep] = useState<string[]>([]);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("input:checked")?.focus();
  }, []);

  const { moves, stays } = pushLater({ blocks, events, nowMin, by, keep });
  const coming = blocks.filter((b) => !b.done && b.startMin > nowMin).sort((a, z) => a.startMin - z.startMin);

  return (
    <div
      ref={ref}
      id="running-late"
      role="group"
      aria-label="Running late"
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        onClose();
      }}
      className="dl-panel mt-4 rounded-2xl border border-[var(--dl-line)] bg-[var(--dl-surface-2)] p-3 sm:p-4"
    >
      <fieldset className="flex flex-wrap items-center gap-2">
        <legend className="sr-only">How late are you?</legend>
        <span aria-hidden="true" className="text-[12.5px] font-semibold text-[var(--dl-ink-2)]">Push back by</span>
        {AMOUNTS.map((m) => (
          <label key={m} className="dl-amount">
            <input type="radio" name="late-by" className="sr-only" checked={by === m} onChange={() => setBy(m)} />
            {m}m
          </label>
        ))}
      </fieldset>

      {coming.length === 0 ? (
        <p className="mt-3 text-[13px] text-[var(--dl-ink-2)]">Nothing left to move: every block has started or is done.</p>
      ) : (
        <ul className="mt-2 divide-y divide-[var(--dl-line)]">
          {coming.map((b) => {
            const move = moves.find((m) => m.id === b.id);
            return (
              <li key={b.id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    className="dl-late-check"
                    checked={!keep.includes(b.id)}
                    onChange={() =>
                      setKeep((ids) => (ids.includes(b.id) ? ids.filter((id) => id !== b.id) : [...ids, b.id]))
                    }
                  />
                  <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{b.title}</span>
                  <span className="text-[12.5px] whitespace-nowrap text-[var(--dl-ink-2)] tabular-nums">
                    {move ? (
                      <>
                        {formatClock(move.from)} <span aria-hidden="true">→</span>
                        <span className="sr-only">to</span> <strong className="text-[var(--dl-ink)]">{formatClock(move.to)}</strong>
                      </>
                    ) : (
                      `${formatClock(b.startMin)}, stays${stays.includes(b.id) ? ": no room before midnight" : ""}`
                    )}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {events.some((e) => e.startMin > nowMin) && (
        <p className="mt-2 text-[12px] text-[var(--dl-ink-3)]">Calendar events stay where they are.</p>
      )}

      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onClose} className="dl-btn dl-btn-ghost pointer-coarse:min-h-[44px]">
          Cancel
        </button>
        <button
          type="button"
          disabled={!moves.length}
          onClick={() => onApply(moves, by)}
          className="dl-btn dl-btn-primary pointer-coarse:min-h-[44px]"
        >
          Move {moves.length} later
        </button>
      </div>
    </div>
  );
}
