/**
 * The player's stepper, and what a practice leaves on the day. Pure: the clock is
 * passed in. A running timer is kept as the time it ENDS, so a hidden or slowed
 * tab is still right when it ticks again.
 */
import { weekStart, type DateKey } from "../dates";
import type { DayRecord } from "../types";
import { MAX_AMOUNT, ROUTINES, type Move, type Routine } from "./catalog";

export type Phase = "ready" | "move" | "rest" | "done";

export interface Step {
  kind: "move" | "rest";
  move: Move; // for a rest, the move just done
  set: number; // 1-based
  sets: number;
  seconds: number | null; // null: waits for "next"
}

/** A plain object: it goes into sessionStorage as it is. */
export interface Session {
  v: 1;
  routine: Routine;
  moves: Move[]; // as they were at the start, so editing the list cannot shift a running session
  phase: Phase;
  at: number; // index into stepsOf(moves)
  paused: boolean;
  endsAt: number | null; // epoch ms, while a timed step runs
  leftMs: number | null; // while a timed step is paused
}

/** For totals only: how long one counted rep is taken to be. */
const SECONDS_PER_REP = 3;

export function stepsOf(moves: Move[]): Step[] {
  const steps: Step[] = [];
  moves.forEach((move, i) => {
    const sets = Math.max(1, Math.round(move.sets ?? 1));
    for (let set = 1; set <= sets; set++) {
      steps.push({ kind: "move", move, set, sets, seconds: move.seconds || null });
      const last = i === moves.length - 1 && set === sets;
      if (!last && move.restSec) steps.push({ kind: "rest", move, set, sets, seconds: move.restSec });
    }
  });
  return steps;
}

export function createSession(routine: Routine, moves: Move[]): Session {
  return { v: 1, routine, moves, phase: "ready", at: 0, paused: false, endsAt: null, leftMs: null };
}

/** The step being done or rested after; null when ready or done. */
export function currentStep(s: Session): Step | null {
  return s.phase === "move" || s.phase === "rest" ? stepsOf(s.moves)[s.at] : null;
}

/** Puts the session at step `at`, timed from `from`. Past the last step it is done. */
function enter(s: Session, steps: Step[], at: number, from: number, paused: boolean): Session {
  const step = steps[at];
  if (!step) return { ...s, phase: "done", at: steps.length, paused: false, endsAt: null, leftMs: null };
  const ms = step.seconds === null ? null : step.seconds * 1000;
  return {
    ...s,
    phase: step.kind,
    at,
    paused,
    endsAt: ms === null || paused ? null : from + ms,
    leftMs: ms !== null && paused ? ms : null,
  };
}

export function start(s: Session, now: number): Session {
  const steps = stepsOf(s.moves);
  return s.phase === "ready" && steps.length ? enter(s, steps, 0, now, false) : s;
}

/**
 * Moves past every timer that has run out, each starting where the one before
 * ended. It stops at a counted move, which waits for "next".
 */
export function tick(s: Session, now: number): Session {
  if (s.endsAt === null || now < s.endsAt) return s;
  const steps = stepsOf(s.moves);
  let next = s;
  while (next.endsAt !== null && now >= next.endsAt) next = enter(next, steps, next.at + 1, next.endsAt, false);
  return next;
}

/** On to the following step: from a move to its rest, from a rest to the next move. */
export function next(s: Session, now: number): Session {
  if (s.phase !== "move" && s.phase !== "rest") return s;
  return enter(s, stepsOf(s.moves), s.at + 1, now, s.paused);
}

/** To the move before, from its beginning. On the first move it starts that one again. */
export function back(s: Session, now: number): Session {
  if (s.phase === "ready") return s;
  const steps = stepsOf(s.moves);
  let at = s.at - 1;
  while (at > 0 && steps[at].kind === "rest") at--;
  return enter(s, steps, Math.max(0, at), now, s.paused);
}

export function pause(s: Session, now: number): Session {
  const t = tick(s, now);
  if (t.paused || (t.phase !== "move" && t.phase !== "rest")) return t;
  return { ...t, paused: true, endsAt: null, leftMs: t.endsAt === null ? null : t.endsAt - now };
}

export function resume(s: Session, now: number): Session {
  if (!s.paused) return s;
  return { ...s, paused: false, endsAt: s.leftMs === null ? null : now + s.leftMs, leftMs: null };
}

/** Whole seconds left on the running or paused timer; null for a counted move. */
export function secondsLeft(s: Session, now: number): number | null {
  const ms = s.endsAt !== null ? s.endsAt - now : s.leftMs;
  return ms === null ? null : Math.max(0, Math.ceil(ms / 1000));
}

export interface Progress {
  step: number; // of `steps`, one for each set of each move; 0 when ready
  steps: number;
  secondsDone: number;
  secondsTotal: number; // counted moves are estimated
}

const lasts = (step: Step) => step.seconds ?? (step.move.reps ?? 10) * SECONDS_PER_REP;
const sum = (steps: Step[]) => steps.reduce((t, step) => t + lasts(step), 0);

export function progress(s: Session, now: number): Progress {
  const all = stepsOf(s.moves);
  const isMove = (step: Step) => step.kind === "move";
  const at = s.phase === "ready" ? -1 : s.at;
  const step = currentStep(s);
  const left = secondsLeft(s, now);
  const inStep = step?.seconds && left !== null ? step.seconds - left : 0;
  return {
    step: all.slice(0, at + 1).filter(isMove).length,
    steps: all.filter(isMove).length,
    secondsDone: sum(all.slice(0, Math.max(0, at))) + Math.max(0, inStep),
    secondsTotal: sum(all),
  };
}

export function serialise(s: Session): Session {
  return { ...s, moves: s.moves.map((m) => ({ ...m })) };
}

const isTime = (v: unknown) => v === null || (typeof v === "number" && Number.isFinite(v));
const isCount = (v: unknown) => v === undefined || (typeof v === "number" && v >= 0 && v <= MAX_AMOUNT);

const isMoveShape = (v: unknown): boolean => {
  const m = v as Move | null;
  return (
    !!m && typeof m.id === "string" && typeof m.name === "string" &&
    [m.seconds, m.reps, m.sets, m.restSec, m.kg].every(isCount) &&
    (m.pic === undefined || typeof m.pic === "string")
  );
};

/** Reads back what `serialise` gave, after JSON. Anything damaged or from another version gives null. */
export function restore(value: unknown): Session | null {
  const s = value as Session | null;
  if (!s || typeof s !== "object" || s.v !== 1 || !ROUTINES.includes(s.routine)) return null;
  if (!Array.isArray(s.moves) || !s.moves.every(isMoveShape)) return null;
  if (typeof s.paused !== "boolean" || !isTime(s.endsAt) || !isTime(s.leftMs)) return null;
  const steps = stepsOf(s.moves);
  if (!Number.isInteger(s.at) || s.at < 0 || s.at > steps.length) return null;

  if (s.phase === "ready" || s.phase === "done") {
    const at = s.phase === "ready" ? 0 : steps.length;
    return s.at === at && !s.paused && s.endsAt === null && s.leftMs === null ? s : null;
  }
  const step = steps[s.at];
  if (!step || step.kind !== s.phase) return null;
  const timed = step.seconds !== null;
  const ok = (s.endsAt !== null) === (timed && !s.paused) && (s.leftMs !== null) === (timed && s.paused);
  return ok ? s : null;
}

/* The block a practice puts on the day, and the history read back from those blocks. */

export const practiceBlockId = (routine: Routine, random: string) => `practice-${routine}-${random}`;

const BLOCK_ID = new RegExp(`^practice-(${ROUTINES.join("|")})-.+$`);

export const routineOfBlock = (id: string): Routine | null => (BLOCK_ID.exec(id)?.[1] as Routine) ?? null;

export const isPracticeBlock = (id: string) => routineOfBlock(id) !== null;

export type Counts = Record<Routine, number> & { total: number };
export interface History extends Counts {
  weeks: (Counts & { week: DateKey })[]; // by its Monday, newest first; only weeks with a practice
}

const noCounts = (): Counts => ({ yoga: 0, gym: 0, home: 0, total: 0 });

/** Done practice blocks on days before `today`. */
export function historyOf(days: Record<DateKey, DayRecord>, today: DateKey): History {
  const all = noCounts();
  const weeks = new Map<DateKey, Counts>();
  for (const [date, day] of Object.entries(days)) {
    if (date >= today) continue;
    for (const block of day.blocks) {
      const routine = block.done ? routineOfBlock(block.id) : null;
      if (!routine) continue;
      const week = weekStart(date);
      const inWeek = weeks.get(week) ?? noCounts();
      weeks.set(week, inWeek);
      for (const c of [all, inWeek]) {
        c[routine]++;
        c.total++;
      }
    }
  }
  return {
    ...all,
    weeks: [...weeks].sort(([a], [b]) => b.localeCompare(a)).map(([week, c]) => ({ week, ...c })),
  };
}
