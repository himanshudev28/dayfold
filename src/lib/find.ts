/** Search over the planner's own items, for the command palette. */
import { addDays, formatDayMonth, formatWeekday, type DateKey } from "./dates";
import { dayBlocks, taskIdOf } from "./plan/link";
import type { PlannerState, ScheduleBlock, ViewId } from "./types";

export interface FindResult {
  kind: "task" | "block" | "event";
  id: string;
  title: string;
  /** "Today · 18:00", "Tomorrow", "Sat 9 Jan". */
  when: string;
  date: DateKey;
  view: ViewId;
}

export const MAX_RESULTS = 8;

/** Without case and accents. Only the Latin marks go: other scripts need theirs. */
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function whenLabel(date: DateKey, today: DateKey, min?: number) {
  const day =
    date === today
      ? "Today"
      : date === addDays(today, 1)
        ? "Tomorrow"
        : date === addDays(today, -1)
          ? "Yesterday"
          : `${formatWeekday(date).slice(0, 3)} ${formatDayMonth(date)}` +
            (date.slice(0, 4) === today.slice(0, 4) ? "" : ` ${date.slice(0, 4)}`);
  if (min === undefined) return day;
  return `${day} · ${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

export function find(state: PlannerState, query: string): FindResult[] {
  const text = plain(query).trim();
  if (text.length < 2) return [];
  const words = text.split(/\s+/);
  const today = state.currentDate;
  const found: (FindResult & { min: number })[] = [];
  const add = (kind: FindResult["kind"], id: string, title: string, date: DateKey, min?: number) => {
    const name = plain(title);
    if (!words.every((w) => name.includes(w))) return;
    const view: ViewId = date === today && kind !== "event" ? "today" : "calendar";
    found.push({ kind, id, title, date, view, when: whenLabel(date, today, min), min: min ?? -1 });
  };

  // A planned block and its task are one thing: one result is enough
  const addBlock = (b: ScheduleBlock, date: DateKey) => {
    const taskId = taskIdOf(b.id);
    if (taskId !== null && found.some((r) => r.kind === "task" && r.id === taskId && r.date === date)) return;
    add("block", b.id, b.title, date, b.startMin);
  };

  for (const t of [...state.tasks, ...state.laterTasks]) {
    add("task", t.id, t.title, t.date !== undefined && t.date > today ? t.date : today);
  }
  for (const b of dayBlocks(state)) addBlock(b, today);
  for (const e of state.calendarEvents) {
    const [h, m] = e.time ? e.time.split(":").map(Number) : [];
    add("event", e.id, e.title, e.date, e.time ? h * 60 + m : undefined);
  }
  for (const [date, record] of Object.entries(state.days)) {
    if (date >= today) continue;
    for (const t of record.tasks) add("task", t.id, t.title, date);
    for (const b of dayBlocks(state, date)) addBlock(b, date);
  }

  const group = (date: DateKey) => (date === today ? 0 : date > today ? 1 : 2);
  return found
    .sort(
      (a, b) =>
        group(a.date) - group(b.date) ||
        (group(a.date) === 2 ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)) ||
        a.min - b.min,
    )
    .slice(0, MAX_RESULTS)
    .map(({ min, ...result }) => (void min, result));
}
