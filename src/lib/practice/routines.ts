/**
 * The three routines as the planner holds them, and what a practice puts on the
 * day. Yoga and Home workout are the person's own lists in data/extras; Gym is
 * the `exercises` list the Health page shows, so there is one gym list. Pure:
 * state in, state out (the same state when there is nothing to change).
 */
import { addDays } from "../dates";
import { exerciseDetail, shownExercises } from "../exercises";
import { busyToday, planDay } from "../plan/planDay";
import { extrasOf, setList } from "../planner-docs";
import { removeOwn, restoreItem, type RemovedItem } from "../remove";
import type { PlannerState, ScheduleBlock, ToneKey, WorkoutExercise } from "../types";
import {
  addMove,
  movesFromExercises,
  picFor,
  removeMove,
  renameMove,
  setAmount,
  shiftMove,
  starterFor,
  type Move,
  type Routine,
} from "./catalog";
import { createSession, historyOf, progress, routineOfBlock, type History } from "./session";

export const ROUTINE_NAME: Record<Routine, string> = { yoga: "Yoga", gym: "Gym", home: "Home workout" };
export const BLOCK_TITLE: Record<Routine, string> = { yoga: "Yoga practice", gym: "Gym workout", home: "Home workout" };

export interface RoutineList {
  moves: Move[];
  /** The demo's starters, shown without being saved. */
  sample: boolean;
}

const restOf = (e: WorkoutExercise) =>
  typeof e.restSec === "number" && Number.isFinite(e.restSec) && e.restSec >= 0 ? e.restSec : undefined;

export function routineList(state: PlannerState, routine: Routine, demo: boolean): RoutineList {
  if (routine === "gym") {
    const shown = shownExercises(state, demo);
    const moves = movesFromExercises(shown).map((m, i) => {
      const rest = restOf(shown[i]);
      return rest === undefined ? m : { ...m, restSec: rest };
    });
    return { moves, sample: false };
  }
  const own = extrasOf(state)[routine].map((m) => {
    const pic = m.pic ?? picFor(m.name);
    return pic ? { ...m, pic } : m;
  });
  // A list the person emptied stays empty; only one never written shows the demo's
  const touched = state.extras?.lists[routine] !== undefined;
  return own.length || touched || !demo ? { moves: own, sample: false } : { moves: starterFor(routine), sample: true };
}

/* ---------- Gym exercises as moves ---------- */

/* Muscles as the Health page names them, so its figure lights up for the starters */
const GYM_MUSCLES: Record<string, string[]> = {
  "gym-push-up": ["Chest", "Arms"],
  "gym-dumbbell-press": ["Shoulders", "Arms"],
  "gym-bent-over-row": ["Upper back", "Arms"],
  "gym-plank": ["Core"],
  "gym-goblet-squat": ["Legs", "Core"],
  "gym-deadlift": ["Legs", "Upper back"],
  "gym-lat-pulldown": ["Upper back", "Arms"],
  "gym-bicep-curl": ["Arms"],
};
const TONES: ToneKey[] = ["sky", "violet", "green", "coral", "sun", "blue", "pink"];

/** "3 × 10 reps × 8 kg · Arms": what the Health page shows and `movesFromExercises` reads back. */
function detailOf(move: Pick<Move, "sets" | "seconds" | "reps" | "kg">, muscles: string): string {
  const sets = move.sets ?? 1;
  const amount = move.reps ? `${move.reps} reps` : move.seconds ? `${move.seconds} sec` : "";
  const parts = [amount ? `${sets} × ${amount}` : sets === 1 ? "1 set" : `${sets} sets`];
  if (move.kg) parts.push(`× ${move.kg} kg`);
  return muscles ? `${parts.join(" ")} · ${muscles}` : parts.join(" ");
}

/** The amount as the person wrote it, with another number of sets in front: "to failure" and "8-12" stay. */
function withSets(written: string, sets: number): string {
  const count = /^\d+(?=\s*(?:[×x*]|sets?\b))/i;
  if (!count.test(written)) return exerciseDetail(sets, written);
  return written.replace(count, String(sets)).replace(/^(\d+\s*)sets?\b/i, sets === 1 ? "$1set" : "$1sets");
}

function exerciseFrom(move: Move, id: string, index: number): WorkoutExercise {
  const muscles = GYM_MUSCLES[move.id] ?? [];
  return {
    id,
    name: move.name,
    detail: detailOf(move, muscles.join(", ")),
    muscles,
    sets: Array.from({ length: move.sets ?? 1 }, () => false),
    tone: TONES[index % TONES.length],
    ...(move.restSec !== undefined && { restSec: move.restSec }),
  };
}

/* ---------- Edits ---------- */

export interface MoveEdit {
  name?: string;
  seconds?: number;
  reps?: number;
  sets?: number;
  restSec?: number;
}

export const LIMITS = { seconds: 3600, reps: 500, sets: 10, restSec: 600 };

const within = (n: number, low: number, high: number) =>
  Number.isFinite(n) ? Math.min(high, Math.max(low, Math.round(n))) : null;

/* An edit may leave the same fields in another order */
const sameMove = (a: Move, b: Move) =>
  Object.keys({ ...a, ...b }).every((k) => a[k as keyof Move] === b[k as keyof Move]);

function editList(moves: Move[], id: string, edit: MoveEdit): Move[] {
  let next = moves;
  if (edit.name !== undefined) next = renameMove(next, id, edit.name);
  const seconds = edit.seconds === undefined ? null : within(edit.seconds, 1, LIMITS.seconds);
  const reps = edit.reps === undefined ? null : within(edit.reps, 1, LIMITS.reps);
  if (seconds !== null) next = setAmount(next, id, { seconds });
  else if (reps !== null) next = setAmount(next, id, { reps });
  for (const key of ["sets", "restSec"] as const) {
    const value = edit[key];
    const n = value === undefined ? null : within(value, key === "sets" ? 1 : 0, LIMITS[key]);
    if (n !== null && next.some((m) => m.id === id && m[key] !== n)) {
      next = next.map((m) => (m.id === id ? { ...m, [key]: n } : m));
    }
  }
  const before = moves.find((m) => m.id === id);
  const after = next.find((m) => m.id === id);
  return before && after && !sameMove(before, after) ? next : moves;
}

function editExercise(state: PlannerState, id: string, edit: MoveEdit): PlannerState {
  const old = state.exercises.find((e) => e.id === id);
  if (!old) return state;
  const [move] = movesFromExercises([old]);
  const rest = restOf(old);
  const current = rest === undefined ? move : { ...move, restSec: rest };
  const [after] = editList([current], id, edit);
  if (after === current) return state;

  const next: WorkoutExercise = { ...old, name: after.name };
  const newAmount = after.seconds !== current.seconds || after.reps !== current.reps;
  if (newAmount || after.sets !== current.sets) {
    const [written, ...rest] = old.detail.split("·");
    const muscles = rest.join("·").trim();
    // Only a changed amount is written again; other sets leave the person's words alone
    next.detail = newAmount
      ? detailOf(after, muscles)
      : [withSets(written.trim(), after.sets ?? 1), muscles].filter(Boolean).join(" · ");
    // A set ticked today stays ticked
    next.sets = Array.from({ length: after.sets ?? 1 }, (_, i) => old.sets[i] ?? false);
  }
  if (edit.restSec !== undefined) next.restSec = after.restSec;
  return { ...state, exercises: state.exercises.map((e) => (e === old ? next : e)) };
}

/* Yoga and Home: the edit works on what is on screen, so the demo's first edit saves its starters */
function onList(state: PlannerState, routine: "yoga" | "home", demo: boolean, fn: (m: Move[]) => Move[]): PlannerState {
  const { moves } = routineList(state, routine, demo);
  const next = fn(moves);
  return next === moves ? state : setList(state, routine, next);
}

export function updateMove(state: PlannerState, routine: Routine, demo: boolean, id: string, edit: MoveEdit): PlannerState {
  if (routine === "gym") return editExercise(state, id, edit);
  return onList(state, routine, demo, (moves) => editList(moves, id, edit));
}

/** -1 is up, 1 is down. The gym swaps among the exercises shown; hidden ones keep their places. */
export function shiftRoutineMove(
  state: PlannerState,
  routine: Routine,
  demo: boolean,
  id: string,
  by: -1 | 1,
): PlannerState {
  if (routine !== "gym") return onList(state, routine, demo, (moves) => shiftMove(moves, id, by));
  const shown = shownExercises(state, demo);
  const from = shown.findIndex((e) => e.id === id);
  const other = shown[from + by];
  if (from < 0 || !other) return state;
  return {
    ...state,
    exercises: state.exercises.map((e) => (e.id === id ? other : e.id === other.id ? shown[from] : e)),
  };
}

/** Adds at the end. `move.id` is made by the caller, so a replayed change adds it once. */
export function addRoutineMove(state: PlannerState, routine: Routine, demo: boolean, move: Move): PlannerState {
  const name = move.name.trim();
  if (!name) return state;
  const clean: Move = {
    id: move.id,
    name,
    ...(move.seconds !== undefined
      ? { seconds: within(move.seconds, 1, LIMITS.seconds) ?? 30 }
      : { reps: within(move.reps ?? 10, 1, LIMITS.reps) ?? 10 }),
    sets: within(move.sets ?? 1, 1, LIMITS.sets) ?? 1,
    restSec: within(move.restSec ?? 0, 0, LIMITS.restSec) ?? 0,
  };
  if (routine !== "gym") return onList(state, routine, demo, (moves) => addMove(moves, clean));
  if (state.exercises.some((e) => e.id === clean.id)) return state;
  return { ...state, exercises: [...state.exercises, exerciseFrom(clean, clean.id, state.exercises.length)] };
}

/** The starter moves, added to a routine. `newId` is asked once per move, before the change. */
export const starterMoves = (routine: Routine, newId: () => string): Move[] =>
  starterFor(routine).map((m) => ({ ...m, id: `${m.id}-${newId()}` }));

export function addStarter(state: PlannerState, routine: Routine, moves: Move[]): PlannerState {
  if (routine !== "gym") {
    const own = extrasOf(state)[routine];
    const fresh = moves.filter((m) => !own.some((o) => o.id === m.id));
    return fresh.length ? setList(state, routine, [...own, ...fresh]) : state;
  }
  const fresh = moves.filter((m) => !state.exercises.some((e) => e.id === m.id));
  if (!fresh.length) return state;
  return {
    ...state,
    exercises: [
      ...state.exercises,
      // The starter's own id, before the random part, names its muscles
      ...fresh.map((m, i) => {
        const base = m.id.slice(0, m.id.lastIndexOf("-"));
        return exerciseFrom({ ...m, id: base }, m.id, state.exercises.length + i);
      }),
    ],
  };
}

/** Takes back only the moves with these ids. */
export function removeMoves(state: PlannerState, routine: Routine, ids: string[]): PlannerState {
  if (routine === "gym") {
    const exercises = state.exercises.filter((e) => !ids.includes(e.id));
    return exercises.length === state.exercises.length ? state : { ...state, exercises };
  }
  const own = extrasOf(state)[routine];
  const next = own.filter((m) => !ids.includes(m.id));
  return next.length === own.length ? state : setList(state, routine, next);
}

export type RemovedMove = { routine: "gym"; item: RemovedItem } | { routine: "yoga" | "home"; move: Move; at: number };

/** The state without the move, and what Undo needs to put it back. */
export function removeRoutineMove(
  state: PlannerState,
  routine: Routine,
  demo: boolean,
  id: string,
): { state: PlannerState; removed: RemovedMove } | null {
  if (routine === "gym") {
    const result = removeOwn(state, "exercise", id);
    return result && { state: result.state, removed: { routine, item: result.removed } };
  }
  const { moves } = routineList(state, routine, demo);
  const at = moves.findIndex((m) => m.id === id);
  if (at < 0) return null;
  return { state: setList(state, routine, removeMove(moves, id)), removed: { routine, move: moves[at], at } };
}

export function restoreRoutineMove(state: PlannerState, removed: RemovedMove): PlannerState {
  if (removed.routine === "gym") return restoreItem(state, removed.item);
  const own = extrasOf(state)[removed.routine];
  if (own.some((m) => m.id === removed.move.id)) return state;
  const next = [...own];
  next.splice(Math.min(removed.at, next.length), 0, removed.move);
  return setList(state, removed.routine, next);
}

/* ---------- The day ---------- */

/** How long the routine takes, counted moves estimated. */
export const routineMinutes = (routine: Routine, moves: Move[]) =>
  Math.ceil(progress(createSession(routine, moves), 0).secondsTotal / 60);

/** A block is never shorter than a quarter hour, and ends on one. */
export const blockLength = (minutes: number) => Math.max(15, Math.ceil(minutes / 15) * 15);

const movesWord = (n: number) => `${n} ${n === 1 ? "move" : "moves"}`;

export function practiceBlock(id: string, routine: Routine, moves: Move[], startMin: number): ScheduleBlock {
  const minutes = routineMinutes(routine, moves);
  const durationMin = blockLength(minutes);
  return {
    id,
    title: BLOCK_TITLE[routine],
    startMin: Math.max(0, Math.min(startMin, 24 * 60 - durationMin)),
    durationMin,
    subtitle: `${movesWord(moves.length)} · about ${minutes} min`,
    tone: "green",
    category: "Health",
  };
}

/** Today's practice of this routine: the one still to do, else a finished one. */
export function todaysPractice(state: PlannerState, routine: Routine): ScheduleBlock | undefined {
  const mine = state.blocks.filter((b) => routineOfBlock(b.id) === routine);
  return mine.find((b) => !b.done) ?? mine[0];
}

/** The block in the next free gap of the planning hours, or null when there is none. */
export function gapFor(
  state: PlannerState,
  routine: Routine,
  moves: Move[],
  id: string,
  nowMin: number,
  window: { from: number; to: number },
): ScheduleBlock | null {
  const length = blockLength(routineMinutes(routine, moves));
  const task = { id, title: BLOCK_TITLE[routine], category: "Health", duration: `${length}m`, done: false, starred: false };
  const [placed] = planDay({ tasks: [task], busy: busyToday(state), nowMin, window }).placed;
  return placed ? practiceBlock(id, routine, moves, placed.startMin) : null;
}

export function addBlock(state: PlannerState, block: ScheduleBlock): PlannerState {
  return state.blocks.some((b) => b.id === block.id) ? state : { ...state, blocks: [...state.blocks, block] };
}

export function removeBlock(state: PlannerState, id: string): PlannerState {
  return state.blocks.some((b) => b.id === id) ? { ...state, blocks: state.blocks.filter((b) => b.id !== id) } : state;
}

/**
 * A finished session. The block it was put on the day as (`block.id`, or any
 * other of this routine still to do) is ticked; without one, a done one is added.
 */
export function finishPractice(state: PlannerState, block: ScheduleBlock): PlannerState {
  const routine = routineOfBlock(block.id);
  const target =
    state.blocks.find((b) => b.id === block.id) ??
    state.blocks.find((b) => !b.done && routineOfBlock(b.id) === routine);
  if (!target) return { ...state, blocks: [...state.blocks, { ...block, done: true }] };
  if (target.done) return state;
  return { ...state, blocks: state.blocks.map((b) => (b === target ? { ...b, done: true } : b)) };
}

/** Past practices and today's finished ones. */
export function practiceHistory(state: PlannerState): History {
  const today = state.currentDate;
  const days = { ...state.days, [today]: { ...state.days[today], date: today, blocks: state.blocks } };
  return historyOf(days as PlannerState["days"], addDays(today, 1));
}
