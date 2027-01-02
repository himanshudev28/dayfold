/**
 * The hero capture box, as pure changes to the planner: split the line, read each
 * part with the Quick Add parser, add them all as one change, and take that change
 * back. It adds no grammar. The caller makes the ids and reads the clock.
 */
import * as add from "./add";
import { addGlasses, gainXp } from "./day";
import { destination, parseQuickAdd, type QuickAddResult } from "./quickAdd";
import { turnedBy, turnTo, undoTurn, type Turned } from "./library/pages";
import { addHabit, removeHabit } from "./today/habits";
import type { PlannerState } from "./types";

export const CAPTURE_EXAMPLES: readonly string[] = [
  "Call Maa tomorrow at 6",
  "Chai ₹20",
  "Finish slides for 45 min",
  "2 glasses of water",
  "Dentist on Friday at 9",
];

type Added = Exclude<QuickAddResult, { kind: "needs-input" }>;

/** One part of the line. With `read` needing input it has a message and no chip. */
export interface CaptureItem {
  text: string;
  read: QuickAddResult;
  chip: string | null;
  message: string | null;
}

const NO_BOOK = "Start a book in the Library first.";
const FULL_WATER = "Already at 12 glasses today.";
const LAST_PAGE = "That book is already at its last page.";
const MOODS = ["Rough", "Low", "Okay", "Good", "Great"];

/* ---------- splitting ---------- */

const NOTE = /^note\s*:/i;
const GOAL = /^goal\s*:/i;
// Only decides whether a part can be read, which hardly depends on the day
const ANY_DAY = "2027-01-01";

const read = (text: string, todayKey: string, nowMin: number) => parseQuickAdd(text, "Auto", todayKey, nowMin);

function splitCommas(segment: string, todayKey: string, nowMin: number): string[] {
  if (NOTE.test(segment) || GOAL.test(segment)) return [segment];
  const pieces = segment.split(/(,\s+)/);
  const parts: string[] = [];
  for (let i = 0; i < pieces.length; i += 2) {
    // A note or goal takes what follows with it, commas and all
    const whole = NOTE.test(pieces[i]) || GOAL.test(pieces[i]);
    const part = (whole ? pieces.slice(i).join("") : pieces[i]).trim();
    if (part) parts.push(part);
    if (whole) break;
  }
  if (parts.length < 2) return [segment];
  const stands = (part: string) => {
    const { kind } = read(part, todayKey, nowMin);
    if (kind === "needs-input") return false;
    return /\S\s+\S/.test(part) || kind === "expense" || kind === "water" || kind === "reading" || kind === "mood";
  };
  return parts.every(stands) ? parts : [segment];
}

/** At every ";", and at ", " where each side is clearly something of its own. */
export function splitCapture(text: string, todayKey = ANY_DAY, nowMin = 0): string[] {
  const segments = text.split(";");
  const parts: string[] = [];
  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i].trim();
    // A note is never split: it runs to the end of the line
    if (NOTE.test(segment)) {
      parts.push(segments.slice(i).join(";").trim());
      break;
    }
    if (!segment) continue;
    const found = splitCommas(segment, todayKey, nowMin);
    // A note that began after a comma runs to the end of the line too
    if (NOTE.test(found[found.length - 1])) {
      parts.push(...found.slice(0, -1), [found[found.length - 1], ...segments.slice(i + 1)].join(";").trim());
      break;
    }
    parts.push(...found);
  }
  return parts;
}

/* ---------- reading ---------- */

/** "Gym · Calendar · Sat 2 Jan 17:00": what it is, then where it goes. */
function chipFor(item: Added, todayKey: string): string {
  const to = destination(item, todayKey).split(" · ");
  switch (item.kind) {
    case "task":
      return !item.date || item.date === todayKey
        ? `${item.title} · ${to[1]}`
        : `${item.title} · ${to[1]} · ${to[0]}`;
    case "event":
      return `${item.title} · ${to[1]} · ${to[0]}`;
    case "expense":
      return `${item.label} · ${to[1]} · ${item.category} · today`;
    case "water":
      return `${item.glasses} ${item.glasses === 1 ? "glass" : "glasses"} · ${to.join(" · ")}`;
    case "reading":
      return `${item.pages} ${item.pages === 1 ? "page" : "pages"} · ${to.join(" · ")}`;
    case "mood":
      return `${MOODS[item.mood]} · ${to.join(" · ")}`;
    case "goal":
      return `${item.title} · ${to.join(" · ")}`;
    case "habit":
      return `${item.name} · ${to.join(" · ")}`;
    case "note":
      return `${item.text} · ${to.join(" · ")}`;
  }
}

/** `noBook`: no book is being read, so pages cannot be logged. */
export function readCapture(
  text: string,
  todayKey: string,
  nowMin: number,
  { asOne = false, noBook = false }: { asOne?: boolean; noBook?: boolean } = {},
): CaptureItem[] {
  const whole = text.trim();
  const parts = !whole ? [] : asOne ? [whole] : splitCapture(whole, todayKey, nowMin);
  return parts.map((part) => {
    let result = read(part, todayKey, nowMin);
    if (noBook && result.kind === "reading") result = { kind: "needs-input", message: NO_BOOK };
    return result.kind === "needs-input"
      ? { text: part, read: result, chip: null, message: result.message }
      : { text: part, read: result, chip: chipFor(result, todayKey), message: null };
  });
}

/* ---------- adding ---------- */

/** No longer called: turning the page counts the day's pages itself (library/pages.ts). */
export type CountPages = (state: PlannerState, date: string, pages: number) => PlannerState;

type Step =
  | { kind: "task" | "event" | "expense" | "note" | "habit"; id: string }
  | { kind: "goal"; id: string; selected: string }
  | { kind: "water"; added: number; at: string; lastTime: string }
  | ({ kind: "pages" } & Turned)
  | { kind: "mood"; from: number | null; to: number };

export interface CaptureUndo {
  day: string;
  planner?: string;
  steps: Step[];
}

export interface ApplyOptions {
  newId: (prefix: string) => string;
  /** The clock as "HH:MM". */
  at: string;
  /** Whose planner this is, so Undo cannot reach into another one. */
  planner?: string;
  countPages?: CountPages;
}

type Outcome = { state: PlannerState; step: Step } | { message: string };

function applyOne(state: PlannerState, item: Added, { newId, at }: ApplyOptions): Outcome {
  switch (item.kind) {
    case "task": {
      const id = newId("t");
      return { state: add.addTask(state, { id, ...item }), step: { kind: "task", id } };
    }
    case "event": {
      const id = newId("ce");
      const { title, date, time, durationMin } = item;
      const next = add.addEvent(state, { id, title, date, time, durationMin, category: "Me", kind: "event" });
      return { state: next, step: { kind: "event", id } };
    }
    case "expense": {
      const id = newId("e");
      const { label, amount, category } = item;
      return { state: add.addExpense(state, { id, label, amount, category, time: at }), step: { kind: "expense", id } };
    }
    case "note": {
      const id = newId("n");
      return { state: add.addNote(state, { id, text: item.text, time: at }), step: { kind: "note", id } };
    }
    case "goal": {
      const id = newId("goal");
      const milestoneId = newId("ms");
      return {
        state: add.addGoal(state, { id, milestoneId, title: item.title, tagline: "Added via Quick add" }),
        step: { kind: "goal", id, selected: state.selectedGoalId },
      };
    }
    case "water": {
      const next = addGlasses(state, item.glasses, at);
      if (next === state) return { message: FULL_WATER };
      const added = next.waterGlasses - state.waterGlasses;
      return { state: next, step: { kind: "water", added, at, lastTime: state.waterLastTime } };
    }
    case "reading": {
      const book = state.books.find((b) => b.status === "reading");
      if (!book) return { message: NO_BOOK };
      const turned = turnedBy(state, book.id, book.currentPage + item.pages);
      if (!turned) return { message: LAST_PAGE };
      return { state: turnTo(state, book.id, turned.to), step: { kind: "pages", ...turned } };
    }
    case "habit": {
      const id = newId("h");
      return { state: addHabit(state, id, { name: item.name, target: "", icon: "move", tone: "sky" }), step: { kind: "habit", id } };
    }
    case "mood":
      return { state: { ...state, todayMood: item.mood }, step: { kind: "mood", from: state.todayMood, to: item.mood } };
  }
}

/**
 * Adds every part that can be added, as one change. The rest come back in `left`
 * with their message, to stay in the box.
 */
export function applyCapture(state: PlannerState, items: CaptureItem[], options: ApplyOptions) {
  let next = state;
  const added: CaptureItem[] = [];
  const left: CaptureItem[] = [];
  const steps: Step[] = [];
  for (const item of items) {
    const outcome = item.read.kind === "needs-input" ? { message: item.read.message } : applyOne(next, item.read, options);
    if ("message" in outcome) {
      left.push({ ...item, read: { kind: "needs-input", message: outcome.message }, chip: null, message: outcome.message });
      continue;
    }
    next = outcome.state;
    added.push(item);
    steps.push(outcome.step);
  }
  const undo: CaptureUndo = { day: state.currentDate, planner: options.planner, steps };
  return { state: next, undo, added, left };
}

/* ---------- undo ---------- */

/** The list without `id`, or the same list when it is not there. */
const without = <T extends { id: string }>(list: T[], id: string) =>
  list.some((x) => x.id === id) ? list.filter((x) => x.id !== id) : list;

function undoOne(state: PlannerState, step: Step): PlannerState {
  switch (step.kind) {
    case "task": {
      // Finished today's tasks are still in `tasks`, marked done
      const ticked = state.tasks.some((t) => t.id === step.id && t.done);
      const next = {
        ...state,
        tasks: without(state.tasks, step.id),
        laterTasks: without(state.laterTasks, step.id),
        blocks: without(state.blocks, `plan-${step.id}`),
      };
      return ticked ? gainXp(next, -10) : next;
    }
    case "event":
      return { ...state, calendarEvents: without(state.calendarEvents, step.id) };
    case "expense":
      return { ...state, expenses: without(state.expenses, step.id) };
    case "note":
      return { ...state, notes: without(state.notes, step.id) };
    case "goal":
      return {
        ...state,
        goals: without(state.goals, step.id),
        selectedGoalId: state.selectedGoalId === step.id ? step.selected : state.selectedGoalId,
      };
    case "water": {
      const next = addGlasses(state, -step.added, step.at);
      return state.waterLastTime === step.at ? { ...next, waterLastTime: step.lastTime } : next;
    }
    case "pages":
      return undoTurn(state, step);
    case "habit":
      return removeHabit(state, step.id)?.state ?? state;
    case "mood":
      return state.todayMood === step.to ? { ...state, todayMood: step.from } : state;
  }
}

/** Takes one capture back. Only on the same day and planner; otherwise the same state. */
export function undoCapture(state: PlannerState, undo: CaptureUndo, planner?: string): PlannerState {
  if (state.currentDate !== undo.day || planner !== undo.planner) return state;
  // Last first, so two entries of one kind unwind to where they began
  return undo.steps.reduceRight(undoOne, state);
}
