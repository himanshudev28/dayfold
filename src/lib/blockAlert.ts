/**
 * Which planned block the "about to start" card is for. Pure: the answers live in
 * the component's memory only, so nothing is saved or synced.
 */
import { dayBlocks, taskIdOf } from "./plan/link";
import type { PlannerState, ScheduleBlock } from "./types";

/** How long before the start the card comes, and how long after it may still first appear. */
export const ALERT_MIN = 5;
export const SNOOZE_MIN = 10;

/** By `alertKey`: "answered" is over with; a number is the minute a snooze ends. */
export type Answers = Readonly<Record<string, number | "answered">>;

/** A block moved to another time or day asks again. */
export const alertKey = (state: PlannerState, b: ScheduleBlock) => `${state.currentDate}|${b.id}|${b.startMin}`;

/**
 * The one block to show, never more: the one already up stays until it is
 * answered, done, moved or over; otherwise the earliest that is due.
 */
export function blockAlert(
  state: PlannerState,
  nowMin: number,
  answers: Answers,
  showing: string | null,
): ScheduleBlock | null {
  const open = dayBlocks(state)
    .filter((b) => taskIdOf(b.id) !== null && !b.done && nowMin < b.startMin + b.durationMin)
    .sort((a, b) => a.startMin - b.startMin);
  const due = (b: ScheduleBlock) => {
    const answer = answers[alertKey(state, b)];
    if (answer === "answered") return false;
    if (answer !== undefined) return nowMin >= answer;
    return nowMin >= b.startMin - ALERT_MIN && nowMin <= b.startMin + ALERT_MIN;
  };
  const up = open.find((b) => alertKey(state, b) === showing && answers[showing!] === undefined);
  return up ?? open.find(due) ?? null;
}
