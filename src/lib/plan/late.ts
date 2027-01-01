/** "Running late": pushes what is still to come. No React, no storage, no clock. */
import type { PlannerState, ScheduleBlock } from "../types";

const MIDNIGHT = 24 * 60;

export interface Move {
  id: string;
  from: number;
  to: number;
}

type Span = Pick<ScheduleBlock, "startMin" | "durationMin">;
const endOf = (b: Span) => b.startMin + b.durationMin;
const overlap = (a: Span, b: Span) => a.startMin < endOf(b) && b.startMin < endOf(a);

/**
 * Every block that has not started and is not done moves `by` minutes. Events,
 * done, past and running blocks and the ids in `keep` (unticked rows) stay. A
 * moved block that hits one of those goes right after it, and later blocks shift
 * only as far as they must to stay behind it. One that would end after midnight stays, is named in
 * `stays`, and the rest is worked out again around it.
 *
 * Pass `dayBlocks(state)`, so that a planned block's tick is the task's.
 */
export function pushLater({
  blocks,
  events,
  nowMin,
  by,
  keep = [],
}: {
  blocks: ScheduleBlock[];
  events: ScheduleBlock[];
  nowMin: number;
  by: number;
  keep?: readonly string[];
}): { moves: Move[]; stays: string[] } {
  if (!(by > 0)) return { moves: [], stays: [] };
  const movable = blocks
    .filter((b) => !b.done && b.startMin > nowMin && !keep.includes(b.id))
    .sort((a, z) => a.startMin - z.startMin);
  const stays = new Set<string>();

  attempt: for (;;) {
    const fixed: Span[] = [...events, ...blocks.filter((b) => !movable.includes(b) || stays.has(b.id))];
    const placed: { was: ScheduleBlock; now: Span }[] = [];
    const moves: Move[] = [];
    for (const b of movable) {
      if (stays.has(b.id)) continue;
      // Blocks that already ran side by side may still do so
      const taken = [...fixed, ...placed.filter((p) => !overlap(p.was, b)).map((p) => p.now)];
      // Never ahead of a block that was before it
      const floor = placed.at(-1)?.now.startMin ?? 0;
      const at = { startMin: Math.max(b.startMin + by, floor), durationMin: b.durationMin };
      for (let hit = taken.find((t) => overlap(at, t)); hit; hit = taken.find((t) => overlap(at, t))) {
        at.startMin = endOf(hit);
      }
      if (endOf(at) > MIDNIGHT) {
        stays.add(b.id);
        continue attempt;
      }
      placed.push({ was: b, now: at });
      moves.push({ id: b.id, from: b.startMin, to: at.startMin });
    }
    return { moves, stays: movable.filter((b) => stays.has(b.id)).map((b) => b.id) };
  }
}

export interface LateUndo {
  day: string;
  moves: Move[];
}

/** Sets each block's start, but only where it is still at `at(move)`. */
function shift(state: PlannerState, moves: Move[], at: (m: Move) => number, to: (m: Move) => number) {
  const done: Move[] = [];
  const blocks = state.blocks.map((b) => {
    const move = moves.find((m) => m.id === b.id && at(m) === b.startMin);
    if (!move) return b;
    done.push(move);
    return { ...b, startMin: to(move) };
  });
  return { state: done.length ? { ...state, blocks } : state, done };
}

/** A block changed since the list was made is left as it is. */
export function applyLate(state: PlannerState, moves: Move[]): { state: PlannerState; undo: LateUndo } {
  const result = shift(state, moves, (m) => m.from, (m) => m.to);
  return { state: result.state, undo: { day: state.currentDate, moves: result.done } };
}

/** Restores a start only where the block still has the moved time. */
export function undoLate(state: PlannerState, { day, moves }: LateUndo): PlannerState {
  return state.currentDate === day ? shift(state, moves, (m) => m.to, (m) => m.from).state : state;
}
