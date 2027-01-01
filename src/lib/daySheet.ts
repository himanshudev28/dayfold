/** A read-only look back at one past day, from the records already kept. */
import type { DateKey } from "./dates";
import { dayBlocks } from "./plan/link";
import type { DayRecord, ExpenseItem, PlannerState, ScheduleBlock, TaskItem } from "./types";

export interface DaySheet {
  date: DateKey;
  mood: number | null; // 0..4
  focusSessions: number;
  focusMinutes: number;
  tasksDone: TaskItem[];
  /** Only tasks dated for this day or before: no record is kept of the others. */
  tasksNotDone: TaskItem[];
  blocks: ScheduleBlock[]; // by start time
  habits: { id: string; name: string; done: boolean }[];
  water: { glasses: number; goal: number };
  steps: { count: number; goal: number };
  spending: { total: number; items: ExpenseItem[] };
  /** The records on either side, for the arrows. */
  previous: DateKey | null;
  next: DateKey | null;
}

const pastKeys = (state: PlannerState) =>
  Object.keys(state.days).filter((k) => k < state.currentDate).sort();

/** The day the "Look back" link opens, or null when there is nothing to show. */
export const latestRecordKey = (state: PlannerState): DateKey | null => pastKeys(state).at(-1) ?? null;

/** Dated tasks that were on the list that day and were finished later, or never. */
function unfinished(state: PlannerState, dateKey: DateKey, record: DayRecord): TaskItem[] {
  const due = (t: TaskItem) => t.date !== undefined && t.date <= dateKey;
  const later = pastKeys(state)
    .filter((k) => k > dateKey)
    .flatMap((k) => state.days[k].tasks.filter(due));
  const open = [...state.tasks, ...state.laterTasks].filter(due);
  const byId = new Map<string, TaskItem>();
  for (const t of [...record.tasks.filter((t) => !t.done), ...later, ...open]) {
    byId.set(t.id, { ...t, done: false });
  }
  for (const t of record.tasks) if (t.done) byId.delete(t.id);
  // Finished before that day: it was not on the list any more
  for (const k of pastKeys(state)) {
    if (k < dateKey) for (const t of state.days[k].tasks) if (t.done) byId.delete(t.id);
  }
  return [...byId.values()];
}

export function daySheet(state: PlannerState, dateKey: DateKey): DaySheet | null {
  const keys = pastKeys(state);
  const at = keys.indexOf(dateKey);
  if (at < 0) return null;
  const record = state.days[dateKey];
  const expenses = record.expenses ?? [];
  return {
    date: dateKey,
    mood: record.mood ?? null,
    focusSessions: record.focusSessions ?? 0,
    focusMinutes: record.focusMinutes ?? 0,
    tasksDone: record.tasks.filter((t) => t.done),
    tasksNotDone: unfinished(state, dateKey, record),
    blocks: dayBlocks(state, dateKey).sort((a, b) => a.startMin - b.startMin),
    habits: state.habits.map((h) => ({ id: h.id, name: h.name, done: record.habitsDone.includes(h.id) })),
    water: { glasses: record.waterGlasses ?? 0, goal: state.waterGoal },
    steps: { count: record.steps ?? 0, goal: state.stepsGoal },
    spending: {
      total: Math.round(expenses.reduce((sum, e) => sum + e.amount, 0) * 100) / 100,
      items: expenses,
    },
    previous: keys[at - 1] ?? null,
    next: keys[at + 1] ?? null,
  };
}
