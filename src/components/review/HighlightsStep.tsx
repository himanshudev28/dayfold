import React from "react";
import { WEEKDAY_SHORT } from "@/lib/dates";
import { MOODS, hasLine } from "@/lib/review/week";
import type { WeeklyReview } from "@/lib/types";

const FIELD =
  "w-full rounded-2xl border border-[var(--dl-line)] bg-[var(--dl-surface-2)] p-3.5 text-[14px] text-[var(--dl-ink)] outline-none focus:border-[var(--dl-primary)] focus-visible:ring-2 focus-visible:ring-[var(--dl-primary)]";

interface Props {
  moods: (number | null)[];
  lines: string[];
  highlight: string;
  willChange: string;
  lastWeek: Partial<WeeklyReview> | undefined;
  onPick: (line: string) => void;
  onType: (key: "highlight" | "willChange", text: string) => void;
}

export function HighlightsStep({ moods, lines, highlight, willChange, lastWeek, onPick, onType }: Props) {
  const spoken = moods.flatMap((m, i) => (m === null ? [] : [`${WEEKDAY_SHORT[i]} ${MOODS[m]}`]));
  return (
    <div className="space-y-4">
      <section>
        <h3 className="dl-label mb-2">Mood this week</h3>
        <div
          role="img"
          aria-label={spoken.length ? `Mood this week: ${spoken.join(", ")}` : "No moods recorded this week"}
          className="grid grid-cols-7 gap-2"
        >
          {moods.map((mood, i) => (
            <div key={i} aria-hidden="true" className="flex flex-col items-center gap-1">
              <div className="flex h-16 w-full items-end overflow-hidden rounded-lg bg-[var(--dl-surface-2)]">
                {mood !== null && (
                  <div
                    className="review-bar w-full rounded-lg bg-[var(--dl-primary)]"
                    style={{ height: `${(mood + 1) * 20}%`, animationDelay: `${i * 30}ms` }}
                  />
                )}
              </div>
              <span className="text-[11px] font-semibold text-[var(--dl-ink-3)]">{WEEKDAY_SHORT[i]}</span>
            </div>
          ))}
        </div>
        {!spoken.length && <p className="mt-2 text-[12px] text-[var(--dl-ink-3)]">No moods recorded this week yet.</p>}
      </section>

      {lines.length > 0 && (
        <section>
          <h3 className="dl-label mb-2">Your good things · tap to keep one</h3>
          <div className="flex flex-wrap gap-2">
            {lines.map((line) => {
              const on = hasLine(highlight, line);
              return (
                <button
                  key={line}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onPick(line)}
                  className={`review-press min-h-11 max-w-full break-words rounded-2xl border px-3.5 py-2 text-left text-[12.5px] cursor-pointer sm:min-h-9 ${
                    on
                      ? "border-[var(--dl-primary)] bg-[var(--dl-primary-soft)] font-semibold text-[var(--dl-ink)]"
                      : "border-[var(--dl-line)] text-[var(--dl-ink-2)]"
                  }`}
                >
                  {line}
                </button>
              );
            })}
          </div>
        </section>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {(
          [
            ["highlight", "What went well?", highlight, lastWeek?.highlight],
            ["willChange", "What will you change?", willChange, lastWeek?.willChange],
          ] as const
        ).map(([key, prompt, value, before]) => (
          <div key={key}>
            <label htmlFor={`review-${key}`} className="mb-1.5 block text-[13.5px] font-semibold text-[var(--dl-ink)]">
              {prompt}
            </label>
            <textarea
              id={`review-${key}`}
              rows={3}
              value={value}
              onChange={(e) => onType(key, e.target.value)}
              className={FIELD}
            />
            {before?.trim() && (
              <p className="mt-1 whitespace-pre-line break-words text-[11.5px] text-[var(--dl-ink-3)]">Last week: {before}</p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
