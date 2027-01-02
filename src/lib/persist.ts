/**
 * Loading and saving. Every stored value is checked field by field, so damaged
 * data costs only the damaged part. The v2 keys are read, never written: they
 * are the owner's backup.
 */
import { formatDayMonth, isDateKey } from "./dates";
import { blankRecord, EMPTY_GRATITUDE, SPEND_CATEGORY_IDS } from "./day";
import { createDemo as createDemoV1, demoHistory as demoHistoryV1, SEED_ANCHOR } from "./demo/v1";
import { createEmptyState, createInitialState, INITIAL_STATE, SPANISH_CARDS } from "./seed";
import { isUntouchedDemo } from "./cloud/shape";
import { readExtras } from "./extras";
import { keptDoc } from "./prefs";
import type { PlannerState } from "./types";

export const STORAGE_KEY = "dayfold_planner_v3";
export const CORRUPT_KEY = "dayfold_planner_corrupt";
export const BEFORE_RESET_KEY = "dayfold_planner_before_reset";
export const V2_KEY = "smartduke_planner_himanshu_v2";
export const V2_GOALS_KEY = "smartduke_planner_himanshu_v2_goal_details";

export type Store = Pick<Storage, "getItem" | "setItem">;

export interface Loaded {
  state: PlannerState;
  /** False when writing would destroy something we could not read or back up. */
  canSave: boolean;
  /** "repaired": some items were unusable and have been dropped; the original was copied. */
  problem: null | "corrupt" | "repaired" | "newer" | "unavailable";
}

/* ---------- Validators ---------- */

/** `lost` counts present-but-unusable values, so the original can be backed up. */
type Ctx = { lost: number };
type Check<T = unknown> = (value: unknown, fallback: unknown, ctx: Ctx) => T;
type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

function scalar<T>(ok: (v: unknown) => boolean, empty: T): Check<T> {
  return (v, fallback, ctx) => {
    if (ok(v)) return v as T;
    if (v !== undefined) ctx.lost += 1;
    return (fallback as T | undefined) ?? empty;
  };
}

const str = scalar((v) => typeof v === "string", "");
const num = scalar((v) => typeof v === "number" && Number.isFinite(v), 0);
const bool = scalar((v) => typeof v === "boolean", false);
const oneOf = <T extends string | number>(values: readonly T[], empty: T = values[0]) =>
  scalar<T>((v) => values.includes(v as T), empty);
const numOrNull = scalar<number | null>((v) => v === null || (typeof v === "number" && Number.isFinite(v)), null);
const dateKey = scalar<string>(isDateKey, "");

/** A key that may be absent; an unusable value is removed. */
const optional =
  (check: Check<unknown>): Check<unknown> =>
  (v, _fallback, ctx) => {
    if (v === undefined) return undefined;
    const before = ctx.lost;
    const out = check(v, undefined, ctx);
    return ctx.lost > before && !isObj(out) && !Array.isArray(out) ? undefined : out;
  };

/** Checks the named keys and keeps any others as they are. */
function shape(fields: Record<string, Check<unknown>>): Check<Obj> {
  return (v, fallbackValue, ctx) => {
    const fallback = fallbackValue as Obj | undefined;
    if (!isObj(v)) {
      if (v !== undefined) ctx.lost += 1;
      v = fallback ?? {};
    }
    const out: Obj = { ...(v as Obj) };
    for (const [key, check] of Object.entries(fields)) {
      const value = check(out[key], fallback?.[key], ctx);
      if (value === undefined) delete out[key];
      else out[key] = value;
    }
    return out;
  };
}

function list<T>(item: Check<T>, keep: (v: unknown) => boolean): Check<T[]> {
  return (v, fallback, ctx) => {
    if (!Array.isArray(v)) {
      if (v !== undefined) ctx.lost += 1;
      return structuredClone((fallback ?? []) as T[]);
    }
    const kept = v.filter(keep);
    ctx.lost += v.length - kept.length;
    return kept.map((x) => item(x, undefined, ctx));
  };
}

/** Objects with an id. */
const items = (fields: Record<string, Check<unknown>>) =>
  list(shape(fields), (x) => isObj(x) && typeof x.id === "string");
const strings = list(str, (x) => typeof x === "string");
const bools = list(bool, (x) => typeof x === "boolean");
const numbers = list(num, (x) => typeof x === "number" && Number.isFinite(x));

/** A dictionary; entries whose key or value is unusable are dropped. */
function dict<T>(item: Check<T>, keyOk: (k: string) => boolean, valueOk: (v: unknown) => boolean): Check<Record<string, T>> {
  return (v, fallback, ctx) => {
    if (!isObj(v)) {
      if (v !== undefined) ctx.lost += 1;
      return structuredClone((fallback ?? {}) as Record<string, T>);
    }
    const out: Record<string, T> = {};
    for (const [key, value] of Object.entries(v)) {
      if (keyOk(key) && valueOk(value)) out[key] = item(value, undefined, ctx);
      else ctx.lost += 1;
    }
    return out;
  };
}

const anyKey = () => true;
/** An earlier version could save under no id at all. No screen shows that, so it goes without counting as lost. */
const named = (check: Check<unknown>): Check<unknown> => (v, fallback, ctx) =>
  check(isObj(v) && "" in v ? Object.fromEntries(Object.entries(v).filter(([key]) => key !== "")) : v, fallback, ctx);
const TONES = ["blue", "violet", "coral", "green", "sky", "sun", "pink", "ink"] as const;
const tone = oneOf(TONES);
const category = oneOf(["Work", "Me", "Family", "Health", "Money", "Trips"] as const, "Me");
const tick = { id: str, text: str, done: bool };
const run = optional(shape({ n: num, on: dateKey }));

/** A list the app cannot work without; an empty one is replaced. */
const nonEmpty =
  <T>(check: Check<T[]>): Check<T[]> =>
  (v, fallback, ctx) => {
    const out = check(v, fallback, ctx);
    return out.length ? out : structuredClone((fallback ?? INITIAL_STATE.family) as T[]);
  };

const tasks = items({
  id: str,
  title: str,
  category: str,
  duration: str,
  done: bool,
  starred: bool,
  subtasks: optional(items(tick)),
  note: optional(str),
});
const blocks = items({
  id: str,
  title: str,
  startMin: num,
  durationMin: num,
  subtitle: str,
  tone,
  category,
  checklist: optional(items(tick)),
  location: optional(str),
  notes: optional(str),
});
const notes = items({ id: str, time: str, text: str });
const expenses = items({ id: str, label: str, amount: num, category: oneOf(SPEND_CATEGORY_IDS), time: str });
const plate = shape({ vegetables: num, protein: num, grains: num, fruit: num });
const gratitude: Check<string[]> = (v, fallback, ctx) => {
  const out = strings(v, fallback ?? EMPTY_GRATITUDE, ctx);
  return [0, 1, 2].map((i) => out[i] ?? "").concat(out.slice(3));
};
const week =
  <T>(check: Check<T[]>, empty: T): Check<T[]> =>
  (v, fallback, ctx) => {
    const out = check(v, fallback ?? [], ctx);
    return Array.from({ length: 7 }, (_, i) => out[i] ?? empty);
  };
const mood = scalar<number | null>((v) => v === null || [0, 1, 2, 3, 4].includes(v as number), null);

const dayRecord = shape({
  tasks,
  blocks,
  habitsDone: strings,
  notes,
  focusSessions: num,
  focusMinutes: num,
  flowers: num,
  mood,
  waterGlasses: num,
  steps: num,
  sleepBedMin: numOrNull,
  sleepWakeMin: numOrNull,
  plate,
  exerciseSets: dict(bools, anyKey, Array.isArray),
  expenses,
  gratitude,
  waterLastTime: optional(str),
});

const days: Check<PlannerState["days"]> = (v, fallback, ctx) => {
  const raw = dict((x) => x as Obj, isDateKey, isObj)(v, fallback, ctx);
  return Object.fromEntries(
    Object.entries(raw).map(([key, value]) => [
      key,
      { ...dayRecord(value, { ...blankRecord(key) }, ctx), date: key },
    ]),
  ) as PlannerState["days"];
};

/** data/prefs or data/extras: absent until something is set. What is inside is held as it came. */
const keptDocument: Check = (v, _fallback, ctx) => {
  if (isObj(v)) {
    // A damaged half is emptied, so the original is worth keeping
    if ([v.set, v.lists].some((part) => part !== undefined && !isObj(part))) ctx.lost += 1;
    return keptDoc(v);
  }
  if (v !== undefined) ctx.lost += 1;
  return undefined;
};

const CHECKS: Record<Exclude<keyof PlannerState, "schemaVersion">, Check> = {
  currentDate: dateKey,
  days: days as Check<unknown>,
  monthBaseline: dict(
    (v, _f, ctx) => dict(num, (k) => SPEND_CATEGORY_IDS.includes(k as never), () => true)(v, undefined, ctx),
    (k) => /^\d{4}-\d{2}$/.test(k),
    isObj,
  ),
  weekPlan: dict(items({ id: str, t: str, c: str }), isDateKey, Array.isArray),
  packed: dict(bool, anyKey, (v) => typeof v === "boolean"),
  plannedMeals: strings,
  weeklyReviews: dict(
    // Nothing filled in: a blank made here would count as this device's edit at the next sync
    shape({
      highlight: optional(str),
      nextFocus: optional(str),
      willChange: optional(str),
      priorities: optional(strings),
      word: optional(str),
    }),
    isDateKey,
    isObj,
  ),
  goalExtras: named(dict(
    shape({
      target: optional(str),
      notes: optional(str),
      order: optional(strings),
      habitIds: optional((v, _f, ctx) => (v === null ? null : strings(v, undefined, ctx))),
    }),
    anyKey,
    isObj,
  )),
  focusTimer: shape({
    mode: oneOf([25, 50] as const),
    taskId: scalar((v) => v === null || typeof v === "string", null),
    endsAt: numOrNull,
    secondsLeft: num,
  }),
  theme: oneOf(["light", "dark"] as const),
  weather: oneOf(["clear", "cloudy", "rain"] as const),
  xp: num,
  level: num,
  blocks,
  tasks,
  laterTasks: tasks,
  habits: items({
    id: str,
    name: str,
    target: str,
    icon: oneOf(["water", "read", "move", "breathe", "journal", "sleep"] as const),
    tone,
    streak: num,
    days: week(bools, false),
    doneToday: bool,
    run,
    oldRun: run,
  }),
  notes,
  focusSessionsDone: num,
  focusSessionsTotal: num,
  focusMinutesToday: num,
  todayMood: mood,
  waterGlasses: num,
  waterGoal: num,
  waterLastTime: str,
  steps: num,
  stepsGoal: num,
  sleepBedMin: num,
  sleepWakeMin: num,
  plate,
  groceries: items(tick),
  exercises: items({ id: str, name: str, detail: str, muscles: strings, sets: bools, tone }),
  goals: items({
    id: str,
    shortTitle: str,
    title: str,
    tagline: str,
    tone,
    milestones: items(tick),
    jarId: optional(str),
  }),
  selectedGoalId: str,
  trips: items({
    id: str,
    title: str,
    dates: str,
    daysAway: num,
    location: str,
    tone,
    packing: items(tick),
    budget: num,
    saved: num,
    nights: optional(num),
  }),
  calendarEvents: items({
    id: str,
    date: dateKey,
    title: str,
    category,
    tone,
    kind: oneOf(["event", "bill", "task", "birthday", "trip"] as const),
    time: optional(str),
    durationMin: optional(num),
  }),
  unscheduled: strings,
  dailyBudget: num,
  monthBudget: optional(num),
  expenses,
  bills: items({
    id: str,
    name: str,
    initial: str,
    dueLabel: str,
    dueDay: num,
    amount: num,
    paid: bool,
    tone,
    paidMonth: optional(str),
    since: optional(dateKey),
  }),
  savingsJars: items({
    id: str,
    name: str,
    subtitle: str,
    saved: num,
    target: num,
    monthly: num,
    tone,
    presets: numbers,
  }),
  family: nonEmpty(items({
    id: str,
    name: str,
    role: str,
    avatar: str,
    tone,
    helpedCount: num,
    edited: optional(bool),
    weekStart: optional(dateKey),
    weekHelped: optional(num),
  })),
  turnChores: items({
    id: str,
    name: str,
    icon: oneOf(["car", "pan", "dishes", "trash"] as const),
    currentId: str,
    nextId: str,
  }),
  birthdays: items({
    id: str,
    name: str,
    dateLabel: str,
    turns: num,
    daysLeft: num,
    tone,
    gifts: items({ ...tick, doneFor: optional(num) }),
  }),
  sharedLists: items({
    id: str,
    list: oneOf(["chores", "groceries"] as const),
    text: str,
    assigneeId: str,
    done: bool,
  }),
  contacts: items({ id: str, name: str, daysSince: num, tone, everyDays: optional(num) }),
  plants: items({
    id: str,
    name: str,
    everyDays: num,
    daysUntilWater: num,
    kind: oneOf(["monstera", "cactus", "fern", "snake"] as const),
  }),
  books: items({
    id: str,
    title: str,
    author: str,
    initials: str,
    pages: num,
    currentPage: num,
    status: oneOf(["read", "reading", "want"] as const, "want"),
    spineColor: str,
    height: num,
    fileHash: optional(str),
    fileSize: optional(num),
  }),
  bookQueueIds: strings,
  removedBookIds: optional(strings),
  sticky: optional(items({ ...tick, kind: oneOf(["note", "todo"] as const) })),
  removedStickyIds: optional(strings),
  prefs: keptDocument,
  extras: keptDocument,
  spanishStreak: num,
  spanishXp: num,
  // Held to the number of cards in validateState, which can see the person's own
  flashcardIndex: (v, fallback, ctx) => Math.abs(Math.trunc(num(v, fallback, ctx) as number)),
  gratitude,
  gratitudeStreak: num,
  journalEntries: items({
    id: str,
    date: str,
    title: str,
    body: str,
    mood: oneOf(["Rough", "Low", "Okay", "Good", "Great"] as const, "Okay"),
    tags: strings,
    dateKey: optional(dateKey),
  }),
  gardenFlowers: week(numbers, 0),
  sleepSetOn: optional(dateKey),
  gratitudeRun: run,
};

/* Missing day data becomes empty, never demo data; everything else falls back to the demo. */
function fallbackState(todayKey: string): PlannerState {
  const demo = createInitialState(todayKey);
  const blank = blankRecord(todayKey);
  return {
    ...demo,
    days: {},
    monthBaseline: {},
    weekPlan: {},
    packed: {},
    weeklyReviews: {},
    goalExtras: {},
    blocks: [],
    tasks: [],
    laterTasks: [],
    notes: [],
    expenses: [],
    journalEntries: [],
    habits: demo.habits.map((h) => ({ ...h, streak: 0, days: Array(7).fill(false), doneToday: false })),
    focusSessionsDone: 0,
    focusMinutesToday: 0,
    waterGlasses: 0,
    waterLastTime: "",
    steps: 0,
    plate: blank.plate,
    gratitude: blank.gratitude,
    gratitudeStreak: 0,
    gardenFlowers: Array(7).fill(0),
  };
}

/* Demo text saved before Dayfold switched to rupees. Only exact demo strings are rewritten. */
const DEMO_MILESTONES: Record<string, string> = {
  "First $1,000": "First ₹1,000",
  "Reach $2,000": "Reach ₹2,000",
  "Final $1,200": "Final ₹1,200",
};

/** The demo family once had the owner of this site in it by name. */
function ownerIsYou(state: PlannerState) {
  state.family = state.family.map((m) => (m.id === "maya" && m.name === "Himanshu" && !m.edited ? { ...m, name: "You" } : m));
}

/** Safe to run any number of times. */
function toRupees(state: PlannerState) {
  state.goals = state.goals.map((g) => ({
    ...g,
    milestones: g.milestones.map((m) =>
      Object.hasOwn(DEMO_MILESTONES, m.text) ? { ...m, text: DEMO_MILESTONES[m.text] } : m
    ),
  }));
  const bills = new Set(state.bills.map((b) => b.name));
  state.calendarEvents = state.calendarEvents.map((e) => {
    const match = e.kind === "bill" ? /^(.+) · \$([\d,.]+)$/.exec(e.title) : null;
    return match && bills.has(match[1]) ? { ...e, title: `${match[1]} · ₹${match[2]}` } : e;
  });
}

export function validateState(raw: Record<string, unknown>, fallback: PlannerState) {
  const ctx: Ctx = { lost: 0 };
  const state: Obj = { schemaVersion: 3 };
  for (const [key, check] of Object.entries(CHECKS) as [keyof PlannerState, Check][]) {
    const value = check(raw[key], fallback[key], ctx);
    if (value !== undefined) state[key] = value;
  }
  const cards = readExtras(state.extras).cards.length || SPANISH_CARDS.length;
  state.flashcardIndex = (state.flashcardIndex as number) % cards;
  toRupees(state as unknown as PlannerState);
  ownerIsYou(state as unknown as PlannerState);
  return { state: state as unknown as PlannerState, lost: ctx.lost };
}

/* ---------- v2 ---------- */

const RETIRED_EVENT_IDS = new Set(["ce11", "ce12"]);
const CATEGORY_TONE = { Work: "blue", Me: "violet", Family: "pink", Health: "green", Money: "sun", Trips: "coral" } as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parseObject(raw: string): Obj | null {
  try {
    const value: unknown = JSON.parse(raw);
    return isObj(value) ? value : null;
  } catch {
    return null;
  }
}

/**
 * v2 had no dates of its own; its "today" was the demo's, 26 December 2026. Its
 * demo is the frozen first one, whatever today's demo has become.
 */
export function migrateV2(saved: Record<string, unknown>, goalsRaw: string | null): PlannerState {
  const seed = createDemoV1(SEED_ANCHOR);
  const { state } = validateState({ ...saved, currentDate: SEED_ANCHOR }, seed);

  // v2 lacked newly seeded events: refresh seed ones, keep moved dates, ticks and the user's own
  const byId = new Map(state.calendarEvents.map((e) => [e.id, e]));
  const seedIds = new Set(seed.calendarEvents.map((e) => e.id));
  state.calendarEvents = [
    ...seed.calendarEvents.map((e) => {
      const prev = byId.get(e.id);
      return prev ? { ...e, date: prev.date || e.date, done: prev.done } : e;
    }),
    ...state.calendarEvents
      .filter((e) => !seedIds.has(e.id) && !RETIRED_EVENT_IDS.has(e.id))
      .map((e) => ({ ...e, date: e.date || SEED_ANCHOR, tone: CATEGORY_TONE[e.category] ?? e.tone })),
  ];

  state.journalEntries = state.journalEntries.map((e) => {
    const m = /^(\d{1,2}) (\w{3})/.exec(e.date);
    const month = m ? MONTHS.indexOf(m[2]) + 1 : 0;
    const key = m ? `2026-${String(month).padStart(2, "0")}-${m[1].padStart(2, "0")}` : "";
    return isDateKey(key) ? { ...e, dateKey: key, date: formatDayMonth(key) } : e;
  });

  state.days = demoHistoryV1(SEED_ANCHOR, state.habits, state.gardenFlowers);
  // v2 showed its sleep times as today's, and had no idea of overdue bills
  state.sleepSetOn = SEED_ANCHOR;
  state.bills = state.bills.map((b) => ({ ...b, since: SEED_ANCHOR }));

  const goals = goalsRaw ? parseObject(goalsRaw) : null;
  if (goals) {
    const extras = CHECKS.goalExtras(goals, undefined, { lost: 0 }) as PlannerState["goalExtras"];
    for (const [id, value] of Object.entries(extras)) {
      state.goalExtras[id] = { ...state.goalExtras[id], ...value };
    }
  }
  return state;
}

/* ---------- Load and save ---------- */

/** Writes `raw` under `key` without ever replacing a different copy already there. */
function keepCopy(store: Store, key: string, raw: string): boolean {
  try {
    const existing = store.getItem(key);
    if (existing === raw) return true;
    store.setItem(existing === null ? key : `${key}_${Date.now()}`, raw);
    return true;
  } catch {
    return false;
  }
}

/**
 * Keeps a copy of the state about to be reset. An untouched demo is not worth
 * keeping over an earlier copy; anything else is added beside it.
 */
export function backUpBeforeReset(store: Store, state: PlannerState, key = BEFORE_RESET_KEY): boolean {
  try {
    if (isUntouchedDemo(state) && store.getItem(key) !== null) return true;
    return keepCopy(store, key, JSON.stringify(state));
  } catch {
    return false;
  }
}

/**
 * The Sticky list again, beside the planner: a tab still on a Dayfold from before
 * Sticky saves the planner without it. `base` is what the server had agreed to then.
 * It never stops the planner from being saved: with no room for it there is no copy,
 * and no outdated one either.
 */
export function saveStickyCopy(store: Store, key: string, state: PlannerState, base?: unknown) {
  const at = `${key}:sticky`;
  try {
    const { sticky, removedStickyIds } = state;
    const raw = sticky ? JSON.stringify({ sticky, removedStickyIds, base }) : null;
    if (store.getItem(at) === raw) return;
    if (raw !== null) return store.setItem(at, raw);
  } catch {
    // no room
  }
  try {
    (store as Partial<Storage>).removeItem?.(at);
  } catch {
    // storage cannot be reached at all
  }
}

export function readStickyCopy(store: Store, key: string) {
  const raw = store.getItem(`${key}:sticky`);
  const found = raw === null ? null : parseObject(raw);
  if (!found) return null;
  const ctx: Ctx = { lost: 0 };
  return {
    sticky: CHECKS.sticky(found.sticky, [], ctx) as PlannerState["sticky"],
    removedStickyIds: CHECKS.removedStickyIds(found.removedStickyIds, undefined, ctx) as string[] | undefined,
    base: isObj(found.base) ? found.base : undefined,
  };
}

export function loadState(store: Store, todayKey: string, key: string = STORAGE_KEY): Loaded {
  let canSave = true;
  let problem: Loaded["problem"] = null;
  /* Nothing of the demo's ever fills a gap in a signed-in person's planner */
  const guest = key === STORAGE_KEY;
  const start = guest ? createInitialState : createEmptyState;
  /* A signed-in user's damaged data stays under their key, so signing out removes it */
  const aside = key === STORAGE_KEY ? CORRUPT_KEY : `${key}:corrupt`;
  const unreadable = (raw: string) => {
    problem = "corrupt";
    if (!keepCopy(store, aside, raw)) canSave = false;
  };

  try {
    const v3 = store.getItem(key);
    if (v3 !== null) {
      const parsed = parseObject(v3);
      // Without its day it is not a planner; accepting it would hide the v2 data
      if (parsed && isDateKey(parsed.currentDate)) {
        if (parsed.sticky === undefined) {
          const kept = readStickyCopy(store, key);
          if (kept) Object.assign(parsed, { sticky: kept.sticky, removedStickyIds: kept.removedStickyIds });
        }
        const newer = typeof parsed.schemaVersion === "number" && parsed.schemaVersion > 3;
        const { state, lost } = validateState(parsed, (guest ? fallbackState : createEmptyState)(parsed.currentDate));
        if (newer) return { state, canSave: false, problem: "newer" };
        if (lost === 0) return { state, canSave: true, problem: null };
        // Parts had to be dropped: keep the original before it is saved over
        const copied = keepCopy(store, aside, v3);
        return { state, canSave: copied, problem: copied ? "repaired" : "corrupt" };
      }
      unreadable(v3);
    }

    // The old keys belong to the guest planner only
    const v2 = key === STORAGE_KEY ? store.getItem(V2_KEY) : null;
    if (v2 !== null) {
      const parsed = parseObject(v2);
      if (parsed) {
        return { state: migrateV2(parsed, store.getItem(V2_GOALS_KEY)), canSave, problem };
      }
      // v2 is never written, so it needs no copy
      if (problem === null) unreadable(v2);
    }
  } catch {
    return { state: start(todayKey), canSave: false, problem: "unavailable" };
  }
  return { state: start(todayKey), canSave, problem };
}

/** Writes the state; false when the browser refused. */
export function saveState(store: Store, state: PlannerState, key: string = STORAGE_KEY): boolean {
  try {
    store.setItem(key, JSON.stringify(state));
  } catch {
    return false;
  }
  // A signed-in user's is written with the rest of their copy
  if (key === STORAGE_KEY) saveStickyCopy(store, key, state);
  return true;
}
