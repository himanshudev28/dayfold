/** Practice routines: what a move is, our starter lists, and pure edits. No React, no storage. */
import type { WorkoutExercise } from "../types";

export const ROUTINES = ["yoga", "gym", "home"] as const;
export type Routine = (typeof ROUTINES)[number];

/** Timed by `seconds` or counted in `reps`. With neither, it ends when the person says so. */
export interface Move {
  id: string;
  name: string;
  seconds?: number;
  reps?: number;
  sets?: number; // 1 when left out
  restSec?: number; // after each set
  kg?: number;
  pic?: string;
}

/** [picture file, name, amount, "s" for seconds or "r" for reps, sets, rest] */
type Starter = [string, string, number, "s" | "r", number, number];

const STARTERS: Record<Routine, Starter[]> = {
  yoga: [
    ["yoga-mountain", "Mountain pose", 30, "s", 1, 10],
    ["yoga-tree", "Tree pose", 30, "s", 2, 10], // one set for each leg
    ["yoga-downward-dog", "Downward dog", 30, "s", 1, 15],
    ["yoga-cat-cow", "Cat-cow", 45, "s", 1, 10],
    ["yoga-cobra", "Cobra", 20, "s", 2, 15],
    ["yoga-child", "Child's pose", 45, "s", 1, 10],
    ["yoga-forward-fold", "Seated forward fold", 40, "s", 1, 15],
    ["yoga-rest", "Final rest", 120, "s", 1, 0],
  ],
  gym: [
    ["gym-push-up", "Push-ups", 8, "r", 2, 60],
    ["gym-dumbbell-press", "Dumbbell press", 10, "r", 2, 60],
    ["gym-bent-over-row", "Bent-over row", 10, "r", 2, 60],
    ["gym-plank", "Plank", 30, "s", 2, 45],
    ["gym-goblet-squat", "Goblet squat", 10, "r", 2, 60],
    ["gym-deadlift", "Deadlift", 8, "r", 2, 90],
    ["gym-lat-pulldown", "Lat pulldown", 10, "r", 2, 60],
    ["gym-bicep-curl", "Bicep curl", 10, "r", 2, 45],
  ],
  home: [
    ["home-jumping-jacks", "Jumping jacks", 30, "s", 1, 20],
    ["home-squat", "Squats", 12, "r", 2, 30],
    ["home-lunge", "Lunges", 16, "r", 2, 30], // 8 for each leg
    ["home-mountain-climber", "Mountain climbers", 20, "s", 2, 30],
    ["home-glute-bridge", "Glute bridge", 12, "r", 2, 30],
    ["home-high-knees", "High knees", 30, "s", 1, 30],
    ["home-wall-sit", "Wall sit", 20, "s", 2, 30],
    ["home-crunch", "Crunches", 12, "r", 2, 30],
  ],
};

const picPath = (file: string) => `/practice/${file}.webp`;

/** Fresh copies each time, so editing one never changes the starters. */
export function starterFor(routine: Routine): Move[] {
  return STARTERS[routine].map(([file, name, amount, unit, sets, restSec]) => ({
    id: file,
    name,
    ...(unit === "s" ? { seconds: amount } : { reps: amount }),
    sets,
    restSec,
    pic: picPath(file),
  }));
}

/** "Push-ups", "push up" and "PUSHUPS" all give "pushup". */
const plainName = (name: string) =>
  name
    .toLowerCase()
    .replace(/['’]/g, "")
    .split(/[^a-z0-9]+/)
    .map((w) => w.replace(/(ss|ch|sh|x)es$/, "$1").replace(/([^s])s$/, "$1"))
    .join("");

const PICS = new Map(
  ROUTINES.flatMap((r) => STARTERS[r].map(([file, name]) => [plainName(name), picPath(file)] as const)),
);

export const picFor = (name: string): string | undefined => PICS.get(plainName(name));

const GYM_REST = 60;

/** No amount is larger: a day in seconds. A session with more could not be restored. */
export const MAX_AMOUNT = 86_400;

const inRange = (n: number | undefined) => n === undefined || n <= MAX_AMOUNT;

/** Reads "3 × 10 × 8 kg · Shoulders" and the like. What it cannot read is left out. */
function readDetail(detail: string): Pick<Move, "sets" | "seconds" | "reps" | "kg"> {
  let text = detail.split("·")[0].trim().toLowerCase();
  const out: Pick<Move, "sets" | "seconds" | "reps" | "kg"> = {};

  // "3 ×", "3 sets", "3 sets of", "3 sets x"
  const sets = text.match(/^(\d+)\s*(?:[×x*]|sets?\b)\s*(?:(?:of\b|[×x*])\s*)?/);
  if (sets) {
    out.sets = Number(sets[1]);
    text = text.slice(sets[0].length);
  }
  const kg = text.match(/(\d+(?:[.,]\d+)?)\s*kgs?\b/);
  if (kg) {
    out.kg = Number(kg[1].replace(",", "."));
    text = text.replace(kg[0], "");
  }
  Object.assign(out, readAmount(text));
  for (const key of ["sets", "seconds", "reps", "kg"] as const) {
    if (!inRange(out[key])) delete out[key];
  }
  return out;
}

/** The seconds or reps at the start of `text`, or neither. */
function readAmount(text: string): Pick<Move, "seconds" | "reps"> {
  const clock = text.match(/^\s*(\d+):([0-5]\d)(?![\d:])/);
  if (clock) return { seconds: Number(clock[1]) * 60 + Number(clock[2]) };

  // "10,8,6" is a list, not a decimal. A range such as "8-12" starts at its lower number.
  const amount = text
    .replace(/^(\s*\d+),(?=\d+\s*,)/, "$1, ")
    .match(/^\s*(\d+(?:[.,]\d+)?)(?:\s*[-–]\s*\d+(?:[.,]\d+)?)?(?![.,:]?\d)\s*([a-z]*)\s*(.*)/);
  if (!amount) return {};
  const [, written, unit, after] = amount;
  const n = Number(written.replace(",", "."));

  if (/^(s|sec|secs|second|seconds)$/.test(unit)) return { seconds: Math.round(n) };
  if (/^(min|mins|minute|minutes)$/.test(unit)) {
    const more = after.match(/^(?:and\s+)?(\d+)\s*(?:s|secs?|seconds?)\b/);
    return { seconds: Math.round(n * 60) + Number(more?.[1] ?? 0) };
  }
  const counted =
    /^(|rep|reps|each)$/.test(unit) || (unit === "per" && /^(side|leg|arm)\b/.test(after));
  if (!counted) return {};
  if (Number.isInteger(n)) return { reps: n };
  // "10,8" is the start of a list; "1.5" is no count.
  return written.includes(",") ? { reps: parseInt(written, 10) } : {};
}

/** The gym list, which is the person's own `exercises`, as moves. */
export function movesFromExercises(exercises: WorkoutExercise[]): Move[] {
  return exercises.map((e) => {
    const { sets, ...read } = readDetail(e.detail);
    const pic = picFor(e.name);
    return {
      id: e.id,
      name: e.name,
      ...read,
      sets: sets || e.sets.length || 1,
      restSec: GYM_REST,
      ...(pic && { pic }),
    };
  });
}

/* Edits for the Yoga and Home lists. An edit that changes nothing returns the same array. */

export type Amount = { seconds: number } | { reps: number };

const count = (n: number) => (n >= 1 && inRange(Math.round(n)) ? Math.round(n) : null);

function change(moves: Move[], id: string, edit: (m: Move) => Move): Move[] {
  return moves.some((m) => m.id === id) ? moves.map((m) => (m.id === id ? edit(m) : m)) : moves;
}

/** Adds at the end. A blank name, an id already in use or too large an amount adds nothing. */
export function addMove(moves: Move[], move: Move): Move[] {
  const name = move.name.trim();
  if (!name || moves.some((m) => m.id === move.id)) return moves;
  if (![move.seconds, move.reps, move.sets, move.restSec, move.kg].every(inRange)) return moves;
  const pic = move.pic ?? picFor(name);
  return [...moves, { ...move, name, ...(pic && { pic }) }];
}

/** The picture follows the name when the new name is a known one; otherwise it stays. */
export function renameMove(moves: Move[], id: string, name: string): Move[] {
  const next = name.trim();
  if (!next) return moves;
  const pic = picFor(next);
  return change(moves, id, (m) => ({ ...m, name: next, ...(pic && { pic }) }));
}

/** Sets seconds or reps and drops the other one. */
export function setAmount(moves: Move[], id: string, amount: Amount): Move[] {
  const n = count("seconds" in amount ? amount.seconds : amount.reps);
  if (n === null) return moves;
  return change(moves, id, (m) => {
    const rest: Move = { ...m };
    delete rest.seconds;
    delete rest.reps;
    return "seconds" in amount ? { ...rest, seconds: n } : { ...rest, reps: n };
  });
}

/** -1 is up, 1 is down. */
export function shiftMove(moves: Move[], id: string, by: -1 | 1): Move[] {
  const from = moves.findIndex((m) => m.id === id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= moves.length) return moves;
  const next = [...moves];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export function removeMove(moves: Move[], id: string): Move[] {
  return moves.some((m) => m.id === id) ? moves.filter((m) => m.id !== id) : moves;
}
