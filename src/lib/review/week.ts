/**
 * The weekly review: what the week's records say, what is written into the
 * review, and next week's priorities as tasks. Pure: no React, no storage.
 */
import { addTask, DEFAULT_TASK_LENGTH } from "../add";
import { addDays, weekKeys } from "../dates";
import { recordFor, weekRecords } from "../day";
import type { PlannerState, TaskItem, WeeklyReview } from "../types";

export const MOODS = ["Rough", "Low", "Okay", "Good", "Great"] as const;
export const WORDS = ["Calm", "Bold", "Steady", "Focus", "Play", "Rest", "Brave"];
export const SLOTS = 3;

/** Monday to Sunday of the current week; null where no mood was recorded, or the day is still to come. */
export const weekMoods = (state: PlannerState): (number | null)[] =>
  weekRecords(state).map((r) => (r && r.mood !== null && MOODS[r.mood] ? r.mood : null));

/** The good things written this week, oldest first, each one once. */
export function weekLines(state: PlannerState): string[] {
  const lines = weekKeys(state.currentDate).flatMap((key) =>
    key > state.currentDate ? [] : (recordFor(state, key)?.gratitude ?? []),
  );
  return [...new Set(lines.map((l) => l.trim()).filter(Boolean))];
}

const linesOf = (text: string) => text.split("\n").map((l) => l.trim());
export const hasLine = (text: string, line: string) => linesOf(text).includes(line);

/** Puts a line on its own row of the text, or takes that row out again. */
export const toggleLine = (text: string, line: string) =>
  hasLine(text, line)
    ? text.split("\n").filter((l) => l.trim() !== line).join("\n")
    : [text.trimEnd(), line].filter(Boolean).join("\n");

/** Three slots to show. A review from before there were slots has its one line in the first. */
export function slotsOf(review: Partial<WeeklyReview> | undefined): string[] {
  const saved = review?.priorities ?? (review?.nextFocus ? [review.nextFocus] : []);
  return Array.from({ length: SLOTS }, (_, i) => saved[i] ?? "");
}

/** `nextFocus` is still written, for older windows and the past-review card. */
export const focusOf = (priorities: string[]) => priorities.map((p) => p.trim()).filter(Boolean).join(" · ");

/**
 * Writes only the keys given. A blank for a key nobody touched would replace,
 * at the next sync, what another device wrote there.
 */
export function writeReview(state: PlannerState, monday: string, patch: Partial<WeeklyReview>): PlannerState {
  const review = { ...state.weeklyReviews[monday], ...patch } as WeeklyReview;
  return { ...state, weeklyReviews: { ...state.weeklyReviews, [monday]: review } };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const blank = (v: unknown) => v === undefined || v === "" || (Array.isArray(v) && v.every((x) => x === ""));
export const differs = (a: unknown, b: unknown) => !(blank(a) && blank(b)) && !same(a, b);

/**
 * Takes back what one sitting wrote: each key in `mine` that still holds it
 * returns to what it was in `before`. A key changed since is left alone.
 */
export function discardWritten(
  state: PlannerState,
  monday: string,
  before: Partial<WeeklyReview> | undefined,
  mine: Partial<WeeklyReview>,
): PlannerState {
  const now = state.weeklyReviews[monday];
  if (!now) return state;
  const review: Record<string, unknown> = { ...now };
  for (const [key, value] of Object.entries(mine)) {
    if (!same(review[key], value)) continue;
    const was = before?.[key as keyof WeeklyReview];
    if (was === undefined) delete review[key];
    else review[key] = was;
  }
  const weeklyReviews = { ...state.weeklyReviews };
  if (Object.keys(review).length) weeklyReviews[monday] = review as unknown as WeeklyReview;
  else delete weeklyReviews[monday];
  return { ...state, weeklyReviews };
}

const key = (title: string) => title.trim().toLowerCase();

export interface Suggestion {
  text: string;
  from: string;
}

/**
 * What could go into next week's slots: milestones put off to next week first,
 * then each goal's next milestone, starred tasks and overdue tasks.
 */
export function suggestions(state: PlannerState, deferred: ReadonlySet<string>, taken: string[]): Suggestion[] {
  const open = state.goals.flatMap((g) => g.milestones.filter((m) => !m.done).map((m) => ({ m, goal: g.shortTitle || g.title })));
  const next = state.goals.flatMap((g) => {
    const m = g.milestones.find((x) => !x.done);
    return m ? [{ text: m.text, from: g.shortTitle || g.title }] : [];
  });
  const tasks = state.tasks.filter((t) => !t.done);
  const all: Suggestion[] = [
    ...open.filter(({ m }) => deferred.has(m.id)).map(({ m, goal }) => ({ text: m.text, from: goal })),
    ...next,
    ...tasks.filter((t) => t.starred).map((t) => ({ text: t.title, from: "Starred" })),
    ...tasks.filter((t) => t.date !== undefined && t.date < state.currentDate).map((t) => ({ text: t.title, from: "Overdue" })),
  ];
  const seen = new Set(taken.map(key));
  return all.filter((s) => {
    if (!key(s.text) || seen.has(key(s.text))) return false;
    seen.add(key(s.text));
    return true;
  }).slice(0, 8);
}

export interface PriorityPlan {
  state: PlannerState;
  /** New tasks dated `monday`. */
  added: number;
  /** Tasks already on the list that got a star. */
  starred: number;
  /** Takes back what this made, in the planner as it is by then. */
  undo: (state: PlannerState) => PlannerState;
}

const mapOpen = (state: PlannerState, fn: (t: TaskItem) => TaskItem): PlannerState => ({
  ...state,
  tasks: state.tasks.map(fn),
  laterTasks: state.laterTasks.map(fn),
});

/**
 * Next week's priorities as starred tasks for `monday`, in one change. The ids
 * come from the week and the slot, so finishing twice, or on two devices, adds
 * nothing twice. A task already open under the same words is starred, not
 * copied. The titles given are kept in the week's review as `tasked`: a task
 * still exactly as the review made it follows its slot's new words, and one
 * changed since in any way is left as it is.
 */
export function priorityTasks(state: PlannerState, monday: string, priorities: string[]): PriorityPlan {
  const week = addDays(monday, -7);
  const before = state.weeklyReviews[week]?.tasked;
  const tasked = Array.from({ length: SLOTS }, (_, i) => before?.[i] ?? "");
  const asMade = (t: TaskItem) =>
    !t.done && t.starred && t.date === monday && t.category === "Work" &&
    t.duration === DEFAULT_TASK_LENGTH && !t.note && !t.subtasks?.length;
  let next = state;
  const added: string[] = [];
  const stars: string[] = [];
  const renamed: { id: string; from: string; to: string }[] = [];
  const done = new Set<string>();

  priorities.slice(0, SLOTS).forEach((raw, slot) => {
    const title = raw.trim();
    if (!title || done.has(key(title))) return;
    done.add(key(title));
    const all = [...next.tasks, ...next.laterTasks];
    const open = all.find((t) => !t.done && key(t.title) === key(title));
    if (open) {
      if (!open.starred) {
        stars.push(open.id);
        next = mapOpen(next, (t) => (t.id === open.id ? { ...t, starred: true } : t));
      }
      return;
    }
    const finished = [...all, ...Object.values(next.days).flatMap((d) => d.tasks)];
    let id = `review-${monday}-${slot + 1}`;
    const own = new RegExp(`^${id}b*$`);
    const mine = all.find((t) => own.test(t.id) && t.title === tasked[slot] && asMade(t));
    if (mine) {
      renamed.push({ id: mine.id, from: mine.title, to: title });
      tasked[slot] = title;
      next = mapOpen(next, (t) => (t.id === mine.id ? { ...t, title } : t));
      return;
    }
    // Finished already under these words: nothing to add
    if (finished.some((t) => t.id.startsWith(`review-${monday}-`) && key(t.title) === key(title))) return;
    while (finished.some((t) => t.id === id)) id += "b";
    added.push(id);
    tasked[slot] = title;
    next = addTask(next, { id, title, duration: DEFAULT_TASK_LENGTH, date: monday });
    next = mapOpen(next, (t) => (t.id === id ? { ...t, starred: true } : t));
  });

  const wrote = added.length + renamed.length > 0;
  if (wrote) next = writeReview(next, week, { tasked });

  const undo = (s: PlannerState): PlannerState => {
    // The remembered titles go back with the tasks, unless written again since
    if (wrote) s = discardWritten(s, week, { tasked: before }, { tasked });
    // One ticked since stays: it is finished work
    const gone = (t: TaskItem) => added.includes(t.id) && !t.done;
    return mapOpen(
      { ...s, tasks: s.tasks.filter((t) => !gone(t)), laterTasks: s.laterTasks.filter((t) => !gone(t)) },
      (t) => {
        const name = renamed.find((r) => r.id === t.id && r.to === t.title);
        if (stars.includes(t.id)) return { ...t, starred: false };
        return name ? { ...t, title: name.from } : t;
      },
    );
  };

  return { state: next, added: added.length + renamed.length, starred: stars.length, undo };
}
