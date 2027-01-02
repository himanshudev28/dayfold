/** A goal can follow one of the person's savings jars. */
import type { GoalItem, PlannerState, SavingsJar } from "../types";

/** The jar the goal follows; none when it follows nothing or the jar was deleted. */
export const jarOfGoal = (state: PlannerState, goal: GoalItem): SavingsJar | undefined =>
  goal.jarId ? state.savingsJars.find((j) => j.id === goal.jarId) : undefined;

/** `jarId` "" unlinks. Null when there is nothing to change. */
export function setGoalJar(state: PlannerState, goalId: string, jarId: string): PlannerState | null {
  const goal = state.goals.find((g) => g.id === goalId);
  if (!goal || (goal.jarId ?? "") === jarId) return null;
  if (jarId && !state.savingsJars.some((j) => j.id === jarId)) return null;
  const next: GoalItem = { ...goal };
  if (jarId) next.jarId = jarId;
  else delete next.jarId;
  return { ...state, goals: state.goals.map((g) => (g === goal ? next : g)) };
}

/** 0 to 100. */
export const jarPercent = (jar: SavingsJar) =>
  jar.target > 0 ? Math.min(100, Math.max(0, Math.round((jar.saved / jar.target) * 100))) : 0;
