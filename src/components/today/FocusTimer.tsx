"use client";

import React, { useState } from "react";
import { ChevronDown, Pause, Play, RotateCcw, Timer } from "lucide-react";
import { EmptyLine } from "@/components/shared/EmptyLine";
import { usePlanner } from "@/lib/store";
import { formatDuration } from "@/lib/schedule";
import { cardShown } from "@/lib/today/cards";
import { focusByTaskOn } from "@/lib/today/focus";
import { useNow } from "@/lib/useNow";
import { NEW_TASK_ID } from "./TodayList";
import "./todayCards.css";

const DIAL_R = 84;
const DIAL_LENGTH = 2 * Math.PI * DIAL_R;

/** The countdown. Only this ticks each second, and only while the timer runs. */
function FocusDial({ mode, endsAt, pausedSeconds }: { mode: number; endsAt: number | null; pausedSeconds: number }) {
  const running = endsAt !== null;
  const now = useNow(running ? 1000 : 60 * 1000);
  const secondsLeft =
    endsAt === null
      ? pausedSeconds
      : Math.min(mode * 60, Math.max(0, Math.ceil((endsAt - now.getTime()) / 1000)));
  const progress = 1 - secondsLeft / (mode * 60);
  const started = running || progress > 0;
  return (
    <div className="flex flex-1 items-center justify-center py-6">
      <div className="relative flex aspect-square w-full max-w-[240px] items-center justify-center">
        <svg viewBox="-4 -4 208 208" aria-hidden="true" className="h-full w-full">
          {Array.from({ length: 60 }, (_, i) => (
            <line
              key={i}
              x1="100"
              y1={i % 5 === 0 ? -2 : 0}
              x2="100"
              y2={i % 5 === 0 ? 4 : 3}
              stroke="var(--dl-line-2)"
              strokeWidth={i % 5 === 0 ? 1.6 : 1}
              strokeLinecap="round"
              transform={`rotate(${i * 6} 100 100)`}
            />
          ))}
          <circle cx="100" cy="100" r={DIAL_R} fill="none" stroke="var(--dl-track)" strokeWidth="10" />
          <circle
            cx="100"
            cy="100"
            r={DIAL_R}
            fill="none"
            stroke="var(--dl-tone-green)"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={DIAL_LENGTH}
            strokeDashoffset={DIAL_LENGTH * (1 - progress)}
            transform="rotate(-90 100 100)"
            opacity={started ? 1 : 0}
            style={{ transition: running ? "stroke-dashoffset 1s linear" : undefined }}
          />
          {started && (
            <g
              style={{
                transform: `rotate(${progress * 360}deg)`,
                transformOrigin: "100px 100px",
                transition: running ? "transform 1s linear" : undefined,
              }}
            >
              <circle cx="100" cy={100 - DIAL_R} r="6" fill="var(--dl-tone-green)" />
            </g>
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span
            className="dl-eyebrow flex items-center gap-1.5 text-[11px]"
            style={running ? { color: "var(--dl-tone-green)" } : undefined}
          >
            {running && <span aria-hidden="true" className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--dl-tone-green)]" />}
            {running ? "FOCUSING" : "READY"}
          </span>
          <div className="dl-font-display text-[48px] leading-none text-[var(--dl-ink)] tabular-nums mt-1">
            {String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:
            {String(secondsLeft % 60).padStart(2, "0")}
          </div>
          <span className="mt-1.5 text-[12px] text-[var(--dl-ink-3)]">
            of {mode} min
          </span>
        </div>
      </div>
    </div>
  );
}

export function FocusTimer() {
  const { state, startFocusTimer, pauseFocusTimer, resetFocusTimer, todayKey } = usePlanner();

  // Focus timer: the store owns it, this only derives what to show
  const { mode, endsAt } = state.focusTimer;
  const running = endsAt !== null;
  const [pickedTaskId, setPickedTaskId] = useState<string | null>(null);
  // A running session is on the timer's own task, which a row of Today's list may have chosen
  if (running && pickedTaskId !== null) setPickedTaskId(null);
  const wantedTaskId = pickedTaskId ?? state.focusTimer.taskId;
  const focusTaskId =
    state.tasks.find((t) => t.id === wantedTaskId)?.id ?? state.tasks[0]?.id ?? "";
  if (!cardShown(state, "focus")) return null;
  const byTask = focusByTaskOn(state, todayKey);
  return (
    <div id="today-focus" className="dl-card p-5 md:p-6 flex flex-col lg:only:col-span-full">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--dl-soft-green)] text-[var(--dl-mint)]">
            <Timer className="h-[18px] w-[18px]" />
          </span>
          <div>
            <h2 className="dl-label">Focus timer</h2>
            <p className="text-[13px] text-[var(--dl-ink-2)]">
              {state.focusSessionsDone} of {state.focusSessionsTotal} sessions ·{" "}
              {state.focusMinutesToday}m today
            </p>
          </div>
        </div>

        {/* Segmented Mode Pill */}
        <div className="mt-4 grid grid-cols-2 rounded-full bg-[var(--dl-surface-2)] p-1">
          {[25, 50].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => resetFocusTimer(m as 25 | 50)}
              className={`h-8 rounded-full text-[12.5px] font-semibold transition-colors cursor-pointer ${
                mode === m
                  ? "bg-[var(--dl-raised)] text-[var(--dl-ink)] shadow-sm"
                  : "text-[var(--dl-ink-2)] hover:text-[var(--dl-ink)]"
              }`}
            >
              {m === 25 ? "25 min sprint" : "50 min deep"}
            </button>
          ))}
        </div>

        <FocusDial mode={mode} endsAt={endsAt} pausedSeconds={state.focusTimer.secondsLeft} />

      <div className="space-y-4">
        <div>
          <div className="dl-eyebrow mb-2">WORKING ON</div>
          <div className="relative">
            <select
              aria-label="Task to focus on"
              value={focusTaskId}
              // While it runs, the timer itself changes task
              onChange={(e) => (running ? startFocusTimer(e.target.value) : setPickedTaskId(e.target.value))}
              className="dl-input h-[35px] cursor-pointer appearance-none pr-9"
            >
              {state.tasks.length === 0 && <option value="">Just focus (no task)</option>}
              {state.tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.starred ? "★ " : ""}
                  {t.title}
                </option>
              ))}
            </select>
            <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[var(--dl-ink-3)]" />
          </div>
          {state.tasks.length === 0 && (
            <EmptyLine
              className="mt-2"
              action={{ label: "Add a task", onClick: () => (document.getElementById(NEW_TASK_ID) ?? document.getElementById("capture-box"))?.focus() }}
            >
              No tasks yet.
            </EmptyLine>
          )}
        </div>

        <div className="flex gap-1.5">
          {Array.from({ length: state.focusSessionsTotal }).map((_, i) => (
            <div
              key={i}
              className="h-1.5 flex-1 rounded-full transition-colors"
              style={{
                background:
                  i < state.focusSessionsDone ? "var(--dl-mint)" : "var(--dl-track)",
              }}
            />
          ))}
        </div>

        {byTask.length > 0 && (
          <div>
            <div className="dl-eyebrow mb-1">BY TASK</div>
            <ul aria-label="Focus by task today" className="flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-[var(--dl-ink-2)]">
              {byTask.map((t) => (
                <li key={t.id} className="flex max-w-full items-baseline gap-1.5">
                  <span className="truncate">{t.title}</span>
                  <span className="shrink-0 font-semibold tabular-nums text-[var(--dl-ink)]">{formatDuration(t.minutes)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() =>
              running ? pauseFocusTimer() : startFocusTimer(focusTaskId || null)
            }
            className="flex flex-1 h-[37px] items-center justify-center gap-2 rounded-full bg-[#0e9f6e] text-[13.5px] font-semibold text-white shadow-md transition-transform hover:scale-[1.01] active:scale-[0.98] cursor-pointer"
          >
            {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {running ? "Pause" : "Start session"}
          </button>
          <button
            type="button"
            aria-label="Reset timer"
            onClick={() => resetFocusTimer()}
            className="dl-btn dl-btn-ghost h-[37px] w-[39px] shrink-0 px-0"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
