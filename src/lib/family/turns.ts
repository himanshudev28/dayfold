/* Whose-turn jobs, and who helped this week. Planner in, planner out; null means nothing to change. */
import { weekStart, type DateKey } from "../dates";
import type { FamilyMember, PlannerState, TurnChore } from "../types";

export type JobValues = { name: string; icon: TurnChore["icon"]; currentId: string };

const ids = (state: PlannerState) => state.family.map((m) => m.id);
/** Someone no longer in the family: their turn is the owner's, as Family shows it. */
const who = (order: string[], id: string) => (order.includes(id) ? id : order[0]);
const after = (order: string[], id: string) => order[(order.indexOf(id) + 1) % order.length];

export function addJob(state: PlannerState, id: string, values: JobValues): PlannerState | null {
  const name = values.name.trim();
  if (!name || state.turnChores.some((c) => c.id === id)) return null;
  const order = ids(state);
  const currentId = who(order, values.currentId);
  const job = { id, name, icon: values.icon, currentId, nextId: after(order, currentId) };
  return { ...state, turnChores: [...state.turnChores, job] };
}

/** Changes only what is given, so an edit made elsewhere meanwhile is kept. */
export function editJob(state: PlannerState, id: string, values: Partial<JobValues>): PlannerState | null {
  const job = state.turnChores.find((c) => c.id === id);
  if (!job) return null;
  const next = { ...job };
  if (values.name !== undefined && values.name.trim()) next.name = values.name.trim();
  if (values.icon !== undefined) next.icon = values.icon;
  if (values.currentId !== undefined && values.currentId !== job.currentId) {
    const order = ids(state);
    next.currentId = who(order, values.currentId);
    next.nextId = after(order, next.currentId);
  }
  return { ...state, turnChores: state.turnChores.map((c) => (c.id === id ? next : c)) };
}

export function removeJob(state: PlannerState, id: string) {
  const at = state.turnChores.findIndex((c) => c.id === id);
  if (at < 0) return null;
  const gone = state.turnChores[at];
  return {
    state: { ...state, turnChores: state.turnChores.filter((c) => c.id !== id) },
    gone,
    undo: (s: PlannerState): PlannerState | null =>
      s.turnChores.some((c) => c.id === id)
        ? null
        : { ...s, turnChores: [...s.turnChores.slice(0, at), gone, ...s.turnChores.slice(at)] },
  };
}

/** Times helped in the week `today` is in. A count from an earlier week reads as none. */
export function weekHelpedOf(member: FamilyMember, today: DateKey): number {
  return member.weekStart === weekStart(today) && typeof member.weekHelped === "number" ? member.weekHelped : 0;
}

/**
 * The demo was never counted by week, so until its first pass its all-time
 * figures stand in for this week's.
 */
export const weekNotStarted = (family: FamilyMember[]) => family.every((m) => m.weekStart === undefined);

/** The job is done: the next person is up, and whoever did it has helped once more. */
export function passTurn(state: PlannerState, jobId: string, today: DateKey, demo = false): PlannerState | null {
  const job = state.turnChores.find((c) => c.id === jobId);
  if (!job) return null;
  const order = ids(state);
  const next = who(order, job.nextId);
  const doer = who(order, job.currentId);
  const monday = weekStart(today);
  const seed = demo && weekNotStarted(state.family);
  return {
    ...state,
    turnChores: state.turnChores.map((c) => (c.id === jobId ? { ...c, currentId: next, nextId: after(order, next) } : c)),
    family: state.family.map((m) => {
      const week = seed ? m.helpedCount : weekHelpedOf(m, today);
      if (m.id === doer) return { ...m, helpedCount: m.helpedCount + 1, weekStart: monday, weekHelped: week + 1 };
      return seed ? { ...m, weekStart: monday, weekHelped: week } : m;
    }),
  };
}
