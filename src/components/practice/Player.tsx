"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Check, ChevronLeft, ChevronRight, Pause, Play, Plus, X } from "lucide-react";
import { ROUTINE_NAME, routineMinutes } from "@/lib/practice/routines";
import { currentStep, progress, secondsLeft, stepsOf, type Session } from "@/lib/practice/session";
import { MovePic } from "./MovePic";

const R = 54;
const C = 2 * Math.PI * R;
const EASE = [0.23, 1, 0.32, 1] as const;

const clock = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : String(s));

/** The ring: a countdown for a timed step, or the reps counted by tapping. */
function Dial({ share, tone, children }: { share: number; tone: string; children: React.ReactNode }) {
  return (
    <span className="relative flex h-[136px] w-[136px] items-center justify-center">
      <svg viewBox="0 0 120 120" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="60" cy="60" r={R} fill="none" stroke="var(--dl-line)" strokeWidth="8" />
        <circle
          cx="60" cy="60" r={R} fill="none" stroke={tone} strokeWidth="8" strokeLinecap="round"
          strokeDasharray={C} strokeDashoffset={C * (1 - Math.min(1, Math.max(0, share)))}
          opacity={share > 0 ? 1 : 0}
        />
      </svg>
      {children}
    </span>
  );
}

function Reps({ target }: { target: number }) {
  const [count, setCount] = useState(0);
  return (
    <button
      type="button"
      onClick={() => setCount((n) => Math.min(target, n + 1))}
      aria-label={`Count a rep: ${count} of ${target}`}
      className="cursor-pointer rounded-full transition-transform duration-150 active:scale-[0.97]"
    >
      <Dial share={count / target} tone="var(--dl-tone-violet)">
        <span className="flex flex-col items-center">
          <span className="dl-display text-[44px] leading-none tabular-nums text-[var(--dl-ink)]">{count}</span>
          <span className="mt-1 flex items-center gap-0.5 text-[12px] font-semibold text-[var(--dl-ink-3)]">
            <Plus className="h-3 w-3" aria-hidden="true" />of {target} reps
          </span>
        </span>
      </Dial>
    </button>
  );
}

const ICON_BUTTON =
  "flex shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--dl-surface-2)] text-[var(--dl-ink-2)] transition-[transform,background-color] duration-150 hover:bg-[var(--dl-line)] active:scale-[0.97]";

export function Player({
  session,
  now,
  onToggle,
  onNext,
  onBack,
  onClose,
  onToday,
}: {
  session: Session;
  now: number;
  onToggle: () => void;
  onNext: () => void;
  onBack: () => void;
  onClose: () => void;
  onToday: () => void;
}) {
  const main = useRef<HTMLButtonElement>(null);
  const done = session.phase === "done";

  // A frame later: the drawer first notes what had the focus, to give it back on closing
  useEffect(() => {
    const later = requestAnimationFrame(() => main.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(later);
  }, [done]);

  const act = useRef({ onToggle, onNext, onBack });
  act.current = { onToggle, onNext, onBack };
  useEffect(() => {
    if (done) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as Element | null)?.closest?.("[data-close], input")) return;
      const run = e.key === " " ? act.current.onToggle : e.key === "ArrowRight" ? act.current.onNext : e.key === "ArrowLeft" ? act.current.onBack : null;
      if (!run) return;
      // Space on a focused button would press it as well
      e.preventDefault();
      if (e.type === "keydown" && !e.repeat) run();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
    };
  }, [done]);

  const name = ROUTINE_NAME[session.routine];
  const { step: at, steps: total } = progress(session, now);
  const step = currentStep(session);

  if (done || !step) {
    return (
      <div className="flex min-h-full flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
        <motion.span
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4, ease: EASE }}
          className="flex h-20 w-20 items-center justify-center rounded-full bg-[var(--dl-soft-green)] text-[var(--dl-tone-green)]"
        >
          <Check className="h-9 w-9" strokeWidth={2.4} aria-hidden="true" />
        </motion.span>
        <h2 className="dl-display text-[34px] leading-tight text-[var(--dl-ink)]">{name} done</h2>
        <p role="status" className="max-w-[300px] text-[14px] text-[var(--dl-ink-2)]">
          {session.moves.length} {session.moves.length === 1 ? "move" : "moves"}, about {routineMinutes(session.routine, session.moves)} minutes. It is ticked on your day.
        </p>
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          <button ref={main} type="button" onClick={onClose} className="dl-btn dl-btn-primary h-11 px-6">Close</button>
          <button type="button" onClick={onToday} className="dl-btn dl-btn-ghost h-11">See it on Today</button>
        </div>
      </div>
    );
  }

  const rest = step.kind === "rest";
  const left = secondsLeft(session, now);
  const upNext = rest ? stepsOf(session.moves)[session.at + 1] : null;
  const shown = upNext?.move ?? step.move;

  return (
    <div className="flex min-h-full flex-1 flex-col gap-4 p-5 sm:p-6">
      <div className="flex shrink-0 items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="dl-display truncate text-[24px] leading-tight text-[var(--dl-ink)]">{name}</h2>
          <p className="text-[12.5px] font-semibold tabular-nums text-[var(--dl-ink-3)]">{at} of {total}</p>
        </div>
        <button type="button" data-close aria-label="Close the player" onClick={onClose} className={`${ICON_BUTTON} h-11 w-11`}>
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div
        role="progressbar"
        aria-label="Session progress"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={rest ? at : at - 1}
        className="h-1.5 shrink-0 overflow-hidden rounded-full bg-[var(--dl-surface-2)]"
      >
        <div
          className="h-full w-full origin-left bg-[var(--dl-tone-green)] transition-transform duration-300 motion-reduce:transition-none"
          style={{ transform: `scaleX(${(rest ? at : at - 1) / total})` }}
        />
      </div>

      <motion.div
        key={session.at}
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.22, ease: EASE }}
        className="flex flex-1 flex-col items-center justify-center gap-3 text-center"
      >
        <MovePic src={shown.pic} className={`aspect-square w-full rounded-[24px] ${rest ? "max-w-[170px]" : "max-w-[min(320px,38dvh)]"}`} />
        <div aria-live="polite">
          <p className="dl-eyebrow">{rest ? "Rest, then" : step.sets > 1 ? `Set ${step.set} of ${step.sets}` : "Now"}</p>
          <h3 className="dl-display mt-1 text-[28px] leading-tight text-[var(--dl-ink)]">
            {shown.name}
            {upNext && upNext.sets > 1 ? `, set ${upNext.set}` : ""}
          </h3>
          {!rest && step.move.kg ? <p className="text-[13px] text-[var(--dl-ink-2)]">{step.move.kg} kg</p> : null}
        </div>

        {left !== null ? (
          <Dial share={left / (step.seconds ?? 1)} tone={rest ? "var(--dl-tone-sky)" : "var(--dl-tone-green)"}>
            <span className="flex flex-col items-center" role="timer" aria-label={`${left} seconds left`}>
              <span className="dl-display text-[44px] leading-none tabular-nums text-[var(--dl-ink)]">{clock(left)}</span>
              <span className="mt-1 text-[12px] font-semibold text-[var(--dl-ink-3)]">{session.paused ? "Paused" : rest ? "rest" : "seconds left"}</span>
            </span>
          </Dial>
        ) : step.move.reps ? (
          <>
            <Reps key={session.at} target={step.move.reps} />
            {session.paused && <p className="text-[12px] font-semibold text-[var(--dl-ink-3)]">Paused</p>}
          </>
        ) : (
          <p className="text-[14px] text-[var(--dl-ink-2)]">{session.paused ? "Paused" : "Take your time, then press next."}</p>
        )}
      </motion.div>

      <div className="flex shrink-0 items-center justify-center gap-4">
        <button type="button" aria-label="Previous move" onClick={onBack} className={`${ICON_BUTTON} h-12 w-12`}>
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <button ref={main} type="button" onClick={onToggle} className="dl-btn dl-btn-primary h-14 min-w-[150px] text-[15px]">
          {session.paused ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}
          {session.paused ? "Resume" : "Pause"}
        </button>
        <button type="button" aria-label="Next move" onClick={onNext} className={`${ICON_BUTTON} h-12 w-12`}>
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <p className="hidden shrink-0 text-center text-[12px] text-[var(--dl-ink-3)] sm:block">
        Space pauses. Left and right arrows move between steps.
      </p>
    </div>
  );
}
