/**
 * The planner as cloud documents and back. The cloud stores dates, never day
 * counters, so two devices passing midnight have nothing to disagree about.
 */
import { billOn, paidUpTo } from "../bills";
import { addDays, diffDays, weekKeys } from "../dates";
import {
  birthdayLabel,
  blankRecord,
  buildDayRecord,
  gratitudeRun,
  habitRun,
  rollTo,
  runLength,
  nextBirthday,
  splitByDate,
} from "../day";
import { FROZEN_DEMOS } from "../demo";
import { keptDoc } from "../prefs";
import { createInitialState } from "../seed";
import type {
  BirthdayItem,
  DayRecord,
  BookItem,
  PlannerState,
  Run,
  StickyItem,
  TaskItem,
  WeekPlanChip,
} from "../types";
import { MAX_REMOVED_BOOKS } from "../books/model";
import { MAX_REMOVED_STICKY } from "../sticky";
import { diffDocs, equal, isCollection, weave, type Doc, type Docs, type Json } from "./merge";

/* Fields that hold lists of things with ids, at any depth */
const LISTS = new Set([
  "tasks", "blocks", "notes", "expenses", "habits", "events", "goals", "trips", "chips", "exercises",
  "groceries", "bills", "jars", "family", "chores", "birthdays", "shared", "contacts", "plants",
  "books", "entries", "subtasks", "checklist", "milestones", "packing", "gifts", "sticky",
]);

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

function encode(value: unknown, key = ""): Json {
  if (Array.isArray(value)) {
    if (!LISTS.has(key)) return value.map((x) => encode(x));
    const list = value as { id: string }[];
    return {
      items: Object.fromEntries(list.map((x) => [x.id, encode(x)])),
      order: list.map((x) => x.id),
    };
  }
  if (!isObj(value)) return value as Json;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k, encode(v, k)]),
  );
}

function decode(value: Json, key = ""): unknown {
  if (LISTS.has(key) && isCollection(value)) {
    const ids = weave(
      value.order.filter((id) => id in value.items),
      Object.keys(value.items).sort(),
    );
    return ids.flatMap((id) => {
      const item = decode(value.items[id]);
      return isObj(item) && typeof item.id === "string" ? [item] : [];
    });
  }
  if (Array.isArray(value)) return value.map((x) => decode(x));
  if (!isObj(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, decode(v as Json, k)]));
}

const list = <T>(doc: Doc | undefined, key: string): T[] =>
  isCollection(doc?.[key]) ? (decode(doc![key], key) as T[]) : [];

/* Lists of plain strings (order matters, no duplicates) */
const encodeSet = (values: string[]): Json => ({
  items: Object.fromEntries(values.map((v) => [v, true])),
  order: [...new Set(values)],
});
function decodeSet(value: Json | undefined): string[] {
  if (!isCollection(value)) return [];
  return weave(
    value.order.filter((id) => id in value.items),
    Object.keys(value.items).sort(),
  );
}

const flags = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, true]));

/** Only what differs from an untouched day, so a day nobody used has no document. */
function encodeDay(r: DayRecord): Doc {
  const out: Obj = {};
  for (const key of ["tasks", "blocks", "notes", "expenses"] as const) {
    if (r[key].length) out[key] = encode(r[key], key);
  }
  if (r.habitsDone.length) out.habitsDone = flags(r.habitsDone);
  for (const key of ["focusSessions", "focusMinutes", "flowers", "waterGlasses", "steps"] as const) {
    if (r[key]) out[key] = r[key];
  }
  if (r.mood !== null) out.mood = r.mood;
  if (r.sleepBedMin !== null) out.sleepBedMin = r.sleepBedMin;
  if (r.sleepWakeMin !== null) out.sleepWakeMin = r.sleepWakeMin;
  const plate = Object.fromEntries(Object.entries(r.plate).filter(([, v]) => v));
  if (Object.keys(plate).length) out.plate = plate;
  const sets = Object.fromEntries(Object.entries(r.exerciseSets).filter(([, v]) => v.some(Boolean)));
  if (Object.keys(sets).length) out.exerciseSets = sets;
  if (r.gratitude.some((g) => g.trim())) out.gratitude = r.gratitude;
  if (r.waterLastTime) out.waterLastTime = r.waterLastTime;
  return out as Doc;
}

function decodeDay(date: string, doc: Doc): DayRecord {
  const blank = blankRecord(date);
  const d = doc as Obj;
  return {
    ...blank,
    ...(d as Partial<DayRecord>),
    date,
    tasks: list(doc, "tasks"),
    blocks: list(doc, "blocks"),
    notes: list(doc, "notes"),
    expenses: list(doc, "expenses"),
    habitsDone: Object.keys((d.habitsDone as Obj) ?? {}).sort(),
    plate: { ...blank.plate, ...(d.plate as Obj) },
    exerciseSets: (d.exerciseSets as DayRecord["exerciseSets"]) ?? {},
  };
}

/** The Sticky list in its document. A deleted item stays deleted, even if another device changed it meanwhile. */
export function stickyFrom(doc: Doc): Pick<PlannerState, "sticky" | "removedStickyIds"> {
  const removed = new Set(decodeSet(doc.removed));
  return {
    sticky: list<StickyItem>(doc, "sticky").filter((x) => !removed.has(x.id)),
    removedStickyIds: [...removed],
  };
}

/** Undefined until something was put there: rules from before Sticky refuse this document. */
export function stickyDoc({ sticky, removedStickyIds }: Pick<PlannerState, "sticky" | "removedStickyIds">): Doc | undefined {
  if (!sticky?.length && !removedStickyIds?.length) return undefined;
  return {
    sticky: encode(sticky ?? [], "sticky"),
    removed: encodeSet((removedStickyIds ?? []).slice(-MAX_REMOVED_STICKY)),
  };
}

/* As many as `firestore.rules` takes */
const MOST_REMOVED = 400;

/**
 * `next` as it may replace `before` on the server: `firestore.rules` lets an item go only
 * if it is in `removed`. An id may be missing there after very many removals offline.
 */
export function rememberRemoved(next: Doc, before: Doc | undefined): Doc {
  const on = (doc: Doc | undefined) => (isCollection(doc?.sticky) ? Object.keys(doc.sticky.items) : []);
  const kept = new Set(on(next));
  const gone = on(before).filter((id) => !kept.has(id));
  const removed = decodeSet(next.removed);
  if (removed.length <= MOST_REMOVED && gone.every((id) => removed.includes(id))) return next;
  return { ...next, removed: encodeSet([...removed.filter((id) => !gone.includes(id)), ...gone].slice(-MOST_REMOVED)) };
}

const journalDoc = (dateKey: string | undefined) => `data/journal-${(dateKey ?? "2026").slice(0, 4)}`;

export function toDocs(state: PlannerState): Docs {
  const today = state.currentDate;
  const records = { ...state.days, [today]: buildDayRecord(state) };
  const docs: Docs = {};
  for (const [date, record] of Object.entries(records)) {
    const doc = encodeDay(record);
    if (Object.keys(doc).length) docs[`days/${date}`] = doc;
  }

  const data = (name: string, value: Obj) => {
    docs[`data/${name}`] = Object.fromEntries(
      Object.entries(value).filter(([, v]) => v !== undefined),
    ) as Doc;
  };

  const gratitude = gratitudeRun(state);
  data("settings", {
    xp: state.xp,
    level: state.level,
    focusSessionsTotal: state.focusSessionsTotal,
    gratitudeRun: gratitude && { ...gratitude },
  });
  // Finished tasks belong to their day's document
  data("tasks", { tasks: encode([...state.tasks.filter((t) => !t.done), ...state.laterTasks], "tasks") });
  data("habits", {
    habits: encode(
      state.habits.map((h) => {
        const { days, doneToday, streak, run, ...rest } = h;
        void [days, doneToday, streak, run];
        return { ...rest, run: habitRun(h, today) };
      }),
      "habits",
    ),
  });
  data("calendar", { events: encode(state.calendarEvents, "events") });
  // Saved under no goal by an earlier version. Firestore refuses a field without a name, and all of Plans with it
  const { "": noGoal, ...goalExtras } = state.goalExtras;
  void noGoal;
  data("plans", {
    goals: encode(state.goals, "goals"),
    goalExtras: encode(goalExtras),
    trips: encode(
      state.trips.map(({ daysAway, ...t }) => ({ ...t, startsOn: addDays(today, daysAway) })),
      "trips",
    ),
    chips: encode(
      Object.keys(state.weekPlan)
        .sort()
        .flatMap((date) => state.weekPlan[date].map((c) => ({ ...c, date }))),
      "chips",
    ),
    packed: state.packed,
    unscheduled: encodeSet(state.unscheduled),
    weeklyReviews: encode(state.weeklyReviews),
  });
  data("health", {
    exercises: encode(
      state.exercises.map(({ sets, ...e }) => ({ ...e, setCount: sets.length })),
      "exercises",
    ),
    plannedMeals: encodeSet(state.plannedMeals),
    waterGoal: state.waterGoal,
    stepsGoal: state.stepsGoal,
  });
  data("money", {
    bills: encode(
      state.bills.map(({ paid, paidMonth, ...b }) => ({
        ...b,
        paidMonth: paidUpTo({ ...b, paid, paidMonth }, today) || undefined,
      })),
      "bills",
    ),
    jars: encode(state.savingsJars, "jars"),
    monthBaseline: state.monthBaseline,
    budget: state.dailyBudget,
  });
  data("home", {
    family: encode(state.family, "family"),
    chores: encode(state.turnChores, "chores"),
    birthdays: encode(
      state.birthdays.map(({ daysLeft, turns, dateLabel, gifts, leapDay, ...b }) => {
        void dateLabel;
        const next = addDays(today, daysLeft);
        const year = Number(next.slice(0, 4));
        return {
          ...b,
          on: leapDay ? "02-29" : next.slice(5),
          born: year - turns,
          gifts: gifts.map(({ done, doneFor, ...g }) => ({
            ...g,
            doneFor: (done ? year : doneFor) || undefined,
          })),
        };
      }),
      "birthdays",
    ),
    shared: encode(state.sharedLists, "shared"),
    groceries: encode(state.groceries, "groceries"),
    contacts: encode(
      state.contacts.map(({ daysSince, ...c }) => ({ ...c, lastContactOn: addDays(today, -daysSince) })),
      "contacts",
    ),
    plants: encode(
      state.plants.map(({ daysUntilWater, ...p }) => ({ ...p, waterOn: addDays(today, daysUntilWater) })),
      "plants",
    ),
  });
  data("library", {
    books: encode(state.books, "books"),
    queue: encodeSet(state.bookQueueIds),
    // Only once a book has been deleted, so nobody else's library document changes
    ...(state.removedBookIds && { removedBooks: encodeSet(state.removedBookIds.slice(-MAX_REMOVED_BOOKS)) }),
    spanishStreak: state.spanishStreak,
    spanishXp: state.spanishXp,
  });
  // On its own and only once it is set: older versions, which do not know it, are refused only this
  if (state.monthBudget !== undefined) data("budget", { month: state.monthBudget });
  const sticky = stickyDoc(state);
  if (sticky) data("sticky", sticky);
  // The same for these two. Already in their stored form, so they are not encoded
  if (state.prefs) data("prefs", keptDoc(state.prefs));
  if (state.extras) data("extras", keptDoc(state.extras));
  for (const entry of state.journalEntries) {
    const name = journalDoc(entry.dateKey);
    const doc = (docs[name] ??= { entries: { items: {}, order: [] } });
    const entries = doc.entries as { items: Doc; order: string[] };
    entries.items[entry.id] = encode(entry);
    entries.order.push(entry.id);
  }
  return docs;
}

/**
 * A task finished in any day is finished: once, in the first such day. An open
 * copy is one edited elsewhere while this was being ticked, so its changes are
 * carried to the finished one. Returns the ids of all finished tasks.
 */
function finishOnce(records: Record<string, DayRecord>, stored: TaskItem[]) {
  const open = new Map(stored.map((t) => [t.id, t]));
  const finished = new Set<string>();
  for (const date of Object.keys(records).sort()) {
    const record = records[date];
    let changed = false;
    const tasks = record.tasks.flatMap((t) => {
      if (finished.has(t.id)) {
        changed = true;
        return [];
      }
      finished.add(t.id);
      const edit = open.get(t.id);
      if (!edit) return [t];
      changed = true;
      return [{ ...t, ...edit, done: true }];
    });
    if (changed) records[date] = { ...record, tasks };
  }
  return finished;
}

/**
 * The open and finished tasks as one list. Each keeps the order its document
 * has; this device's list only decides how the two are mixed. Otherwise two
 * devices would forever correct each other's order.
 */
function interleave(local: TaskItem[], open: TaskItem[], done: TaskItem[]) {
  const queueOf = new Map([...open.map((t) => [t.id, open] as const), ...done.map((t) => [t.id, done] as const)]);
  const queues = new Map([[open, [...open]], [done, [...done]]]);
  const out: TaskItem[] = [];
  const placed = new Set<string>();
  for (const { id } of local) {
    const from = queueOf.get(id);
    if (!from || placed.has(id)) continue;
    const queue = queues.get(from)!;
    while (queue.length) {
      const next = queue.shift()!;
      out.push(next);
      placed.add(next.id);
      if (next.id === id) break;
    }
  }
  return [...out, ...queues.get(open)!, ...queues.get(done)!];
}

/**
 * Rebuilds the planner from `docs`. `local` supplies what is never synced (the
 * day shown, theme, timer) and the order of things the documents do not order.
 */
export function fromDocs(docs: Docs, local: PlannerState): PlannerState {
  const today = local.currentDate;
  const get = (name: string) => (docs[`data/${name}`] ?? {}) as Doc & Obj;
  const settings = get("settings");
  const plans = get("plans");
  const health = get("health");
  const money = get("money");
  const home = get("home");
  const library = get("library");
  const removed = new Set(decodeSet(library.removedBooks));

  const localRecords: Record<string, DayRecord> = { ...local.days, [today]: buildDayRecord(local) };
  const records: Record<string, DayRecord> = {};
  for (const [date, record] of Object.entries(localRecords)) {
    // Days nobody used have no document
    if (Object.keys(encodeDay(record)).length === 0) records[date] = record;
  }
  for (const [name, doc] of Object.entries(docs)) {
    if (!name.startsWith("days/")) continue;
    const date = name.slice(5);
    const mine = localRecords[date];
    records[date] = mine && equal(encodeDay(mine), doc) ? mine : decodeDay(date, doc);
  }
  const stored = list<TaskItem>(get("tasks"), "tasks");
  const finished = finishOnce(records, stored);
  const { [today]: todayRecord, ...days } = records;
  const now = todayRecord ?? blankRecord(today);

  const { due, later: laterTasks } = splitByDate(
    stored.filter((t) => !finished.has(t.id)),
    today,
  );
  const tasks = interleave(local.tasks, due, now.tasks.map((t) => ({ ...t, done: true })));

  const week = weekKeys(today);
  const at = (key: string) => (key <= today ? records[key] : undefined);
  const habits = list<PlannerState["habits"][number]>(get("habits"), "habits").map((h) => ({
    ...h,
    days: week.map((k) => at(k)?.habitsDone.includes(h.id) ?? false),
    doneToday: now.habitsDone.includes(h.id),
    streak: runLength(h.run, today),
  }));
  const gratitude = settings.gratitudeRun as unknown as Run | undefined;

  const weekPlan: Record<string, WeekPlanChip[]> = {};
  for (const chip of list<WeekPlanChip & { date: string }>(plans, "chips")) {
    const { date, ...rest } = chip;
    (weekPlan[date] ??= []).push(rest);
  }

  const journal = Object.keys(docs)
    .filter((name) => name.startsWith("data/journal-"))
    .sort()
    .reverse()
    .flatMap((name) => list<PlannerState["journalEntries"][number]>(docs[name], "entries"));

  const slept = now.sleepBedMin !== null && now.sleepWakeMin !== null;
  const next: PlannerState = {
    ...local,
    days,
    xp: settings.xp as number,
    level: settings.level as number,
    focusSessionsTotal: settings.focusSessionsTotal as number,
    // Until set today, the sliders start wherever this device left them
    sleepBedMin: slept ? now.sleepBedMin! : local.sleepBedMin,
    sleepWakeMin: slept ? now.sleepWakeMin! : local.sleepWakeMin,
    sleepSetOn: slept ? today : undefined,
    gratitude: now.gratitude,
    gratitudeRun: gratitude,
    gratitudeStreak: runLength(gratitude, today),
    tasks,
    laterTasks,
    blocks: now.blocks,
    notes: now.notes,
    expenses: now.expenses,
    focusSessionsDone: now.focusSessions,
    focusMinutesToday: now.focusMinutes,
    todayMood: now.mood,
    waterGlasses: now.waterGlasses,
    waterLastTime: now.waterLastTime ?? "",
    steps: now.steps,
    plate: { ...now.plate },
    habits,
    gardenFlowers: week.map((k) => at(k)?.flowers ?? 0),
    calendarEvents: list(get("calendar"), "events"),
    goals: list(plans, "goals"),
    goalExtras: decode(plans.goalExtras ?? {}) as PlannerState["goalExtras"],
    trips: list<Obj & { startsOn: string }>(plans, "trips").map(({ startsOn, ...t }) => ({
      ...t,
      daysAway: diffDays(today, startsOn),
    })) as unknown as PlannerState["trips"],
    weekPlan,
    packed: (plans.packed ?? {}) as PlannerState["packed"],
    unscheduled: decodeSet(plans.unscheduled),
    weeklyReviews: decode(plans.weeklyReviews ?? {}) as PlannerState["weeklyReviews"],
    exercises: list<Obj & { id: string; setCount: number }>(health, "exercises").map(
      ({ setCount, ...e }) => ({
        ...e,
        sets: Array.from({ length: setCount }, (_, i) => now.exerciseSets[e.id]?.[i] ?? false),
      }),
    ) as unknown as PlannerState["exercises"],
    plannedMeals: decodeSet(health.plannedMeals),
    waterGoal: health.waterGoal as number,
    stepsGoal: health.stepsGoal as number,
    bills: list<PlannerState["bills"][number]>(money, "bills").map((b) => billOn(b, today)),
    savingsJars: list(money, "jars"),
    monthBaseline: (money.monthBaseline ?? {}) as PlannerState["monthBaseline"],
    dailyBudget: money.budget as number,
    monthBudget: docs["data/budget"]?.month as number | undefined,
    family: list(home, "family"),
    turnChores: list(home, "chores"),
    birthdays: list<Obj & { on: string; born: number; gifts?: BirthdayItem["gifts"] }>(home, "birthdays").map(
      ({ on, born, gifts, ...b }) => {
        const date = nextBirthday(on, today);
        const year = Number(date.slice(0, 4));
        return {
          ...b,
          turns: year - born,
          ...(on === "02-29" && { leapDay: true }),
          daysLeft: diffDays(today, date),
          dateLabel: birthdayLabel(date, { turns: year - born, ageUnknown: b.ageUnknown as boolean | undefined }),
          gifts: (gifts ?? []).map((g) => ({ ...g, done: g.doneFor === year })),
        };
      },
    ) as unknown as PlannerState["birthdays"],
    sharedLists: list(home, "shared"),
    groceries: list(home, "groceries"),
    contacts: list<Obj & { lastContactOn: string }>(home, "contacts").map(({ lastContactOn, ...c }) => ({
      ...c,
      daysSince: diffDays(lastContactOn, today),
    })) as unknown as PlannerState["contacts"],
    plants: list<Obj & { waterOn: string }>(home, "plants").map(({ waterOn, ...p }) => ({
      ...p,
      daysUntilWater: diffDays(today, waterOn),
    })) as unknown as PlannerState["plants"],
    // A deleted book stays deleted, even if another device changed it meanwhile
    books: list<BookItem>(library, "books").filter((b) => !removed.has(b.id)),
    bookQueueIds: decodeSet(library.queue).filter((id) => !removed.has(id)),
    removedBookIds: library.removedBooks === undefined ? undefined : [...removed],
    spanishStreak: library.spanishStreak as number,
    spanishXp: library.spanishXp as number,
    journalEntries: journal,
    // Without a document the list is empty, or not known here yet when this copy is older than Sticky
    ...(docs["data/sticky"] ? stickyFrom(docs["data/sticky"]) : { sticky: local.sticky && [], removedStickyIds: undefined }),
    prefs: docs["data/prefs"] && keptDoc(docs["data/prefs"]),
    extras: docs["data/extras"] && keptDoc(docs["data/extras"]),
  };
  if (!slept) delete next.sleepSetOn;
  if (!gratitude) delete next.gratitudeRun;
  if (next.monthBudget === undefined) delete next.monthBudget;
  if (!next.prefs) delete next.prefs;
  if (!next.extras) delete next.extras;
  return next;
}

/**
 * True when nothing has been changed since the demo was created, however many
 * days have passed. Its history starts six days before the day it was made.
 * It may be today's demo or an earlier one the browser still holds.
 */
export function isUntouchedDemo(state: PlannerState): boolean {
  const first = Object.keys(state.days).sort()[0];
  if (!first) return false;
  const made = addDays(first, 6);
  const docs = toDocs(state);
  return [createInitialState, ...FROZEN_DEMOS].some((create) => {
    const demo = rollTo(create(made), state.currentDate);
    // A demo from before Sticky never had its examples
    if (state.sticky === undefined) delete demo.sticky;
    return diffDocs(toDocs(demo), docs).length === 0;
  });
}
