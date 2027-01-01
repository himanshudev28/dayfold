import React from "react";
import { Check, Clock } from "lucide-react";
import type { GoalItem } from "@/lib/types";

interface Props {
  goals: GoalItem[];
  /** Milestones put off to next week: they stay open. */
  deferred: ReadonlySet<string>;
  onDone: (goalId: string, milestoneId: string, last: boolean) => void;
  onDefer: (milestoneId: string) => void;
}

const BUTTON =
  "review-press inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-full px-3.5 text-[12px] font-semibold cursor-pointer sm:min-h-9 sm:flex-none";

export function GoalsStep({ goals, deferred, onDone, onDefer }: Props) {
  if (!goals.length) {
    return (
      <p className="text-[13.5px] text-[var(--dl-ink-2)]">
        No goals yet. Add one on the Plans page and it will show up here.
      </p>
    );
  }
  return (
    <ul className="space-y-3">
      {goals.map((g) => {
        const next = g.milestones.find((m) => !m.done);
        const done = g.milestones.filter((m) => m.done).length;
        const pct = Math.round((done / Math.max(1, g.milestones.length)) * 100);
        const put = next !== undefined && deferred.has(next.id);
        return (
          <li
            key={g.id}
            className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-[var(--dl-line)] bg-[var(--dl-surface-2)]/60 p-4"
          >
            <span
              className="dl-font-display w-[72px] shrink-0 text-[34px] leading-none"
              style={{ color: g.tone === "ink" ? "var(--dl-slate)" : `var(--dl-tone-${g.tone})` }}
            >
              {pct}%
            </span>
            <div className="min-w-0 flex-1 basis-40">
              <div className="break-words text-[13.5px] font-semibold text-[var(--dl-ink)]">{g.title}</div>
              <div className="break-words text-[12px] text-[var(--dl-ink-3)]">
                {next ? `Next: ${next.text}` : g.milestones.length ? "All milestones done!" : "No milestones yet."}
              </div>
              {put && <div className="text-[11.5px] font-semibold text-[var(--dl-ink-2)]">Kept open. It is suggested for next week.</div>}
            </div>
            {next && (
              <div className="flex w-full gap-2 sm:w-auto">
                <button
                  type="button"
                  aria-label={`Done it: ${next.text}`}
                  onClick={() => onDone(g.id, next.id, done + 1 === g.milestones.length)}
                  className={`${BUTTON} dl-btn-primary`}
                >
                  <Check className="h-3.5 w-3.5" />
                  Done it
                </button>
                <button
                  type="button"
                  aria-label={`Next week: ${next.text}`}
                  aria-pressed={put}
                  onClick={() => onDefer(next.id)}
                  className={`${BUTTON} ${put ? "border border-[var(--dl-primary)] bg-[var(--dl-primary-soft)] text-[var(--dl-ink)]" : "dl-btn-ghost"}`}
                >
                  <Clock className="h-3.5 w-3.5" />
                  Next week
                </button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
