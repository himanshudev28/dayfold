/**
 * Adding and changing one's own bills, savings jars, birthdays, time blocks,
 * family members, contacts, plants and gym exercises, and changing tasks, calendar events,
 * goals, journal entries and the budget. No React, no storage.
 */
import { billOn, paidUpTo } from "./bills";
import { daysInMonth, diffDays, monthKey } from "./dates";
import { birthdayLabel, nextBirthday, splitByDate } from "./day";
import { mirrorsBill, mirrorsBirthday } from "./remove";
import { coveredMinutes, DAY_END_MIN, DAY_START_MIN } from "./schedule";
import type {
  BillItem, BirthdayItem, CalendarEvent, ContactBubble, JournalEntry, PlannerState, PlantItem, SavingsJar, ScheduleBlock, ToneKey,
} from "./types";

type Category = CalendarEvent["category"];

/** What each form hands over. The form has checked it: names are not empty, amounts are numbers. */
export interface ItemValues {
  bill: { name: string; amount: number; dueDay: number; sub: boolean };
  jar: { name: string; target: number; saved: number; monthly: number };
  /** `born` is null when the year is not known. */
  birthday: { name: string; month: number; day: number; born: number | null; gifts: string[] };
  block: { title: string; startMin: number; durationMin: number; place: string; category: Category };
  task: { title: string; category: string; duration: string; date: string; note: string };
  event: { title: string; date: string; time: string; durationMin: number; category: Category };
  budget: { month: number; day: number };
  member: { name: string; role: string };
  /** `last` is the day of the last call. */
  contact: { name: string; everyDays: number; last: string };
  /** `last` is the day it was last watered. */
  plant: { name: string; kind: PlantItem["kind"]; everyDays: number; last: string };
  goal: { title: string; tagline: string; tone: ToneKey };
  entry: { title: string; body: string; mood: JournalEntry["mood"]; tags: string[] };
  /** `detail` says how much, such as "3 × 12 reps"; `sets` is how many are ticked off. */
  exercise: { name: string; detail: string; sets: number };
}
export type ItemKind = keyof ItemValues;

/** The form that is open: for a new item, or for the one with this id. */
export type Editing = { kind: ItemKind; id?: string };
export type ItemEdit = { [K in ItemKind]: { kind: K; id?: string; values: ItemValues[K] } }[ItemKind];

export const CATEGORY_TONE: Record<Category, ToneKey> = {
  Work: "blue",
  Me: "violet",
  Family: "pink",
  Health: "green",
  Money: "sun",
  Trips: "coral",
};

const pad = (n: number) => String(n).padStart(2, "0");
const NEW_TONES: ToneKey[] = ["sky", "violet", "green", "coral", "sun", "blue", "pink"];
const nextTone = (list: unknown[]) => NEW_TONES[list.length % NEW_TONES.length];

/* ---------- Bills ---------- */

/** The demo's bills are drawn in other colours than the ones stored with them. */
const DEMO_LOOK: Record<string, { tone: ToneKey; sub?: boolean }> = {
  bl1: { tone: "sun" },
  bl2: { tone: "ink" },
  bl3: { tone: "coral", sub: true },
  bl4: { tone: "violet", sub: true },
  bl5: { tone: "blue" },
  bl6: { tone: "sky" },
  bl7: { tone: "green", sub: true },
};
/** Colour of a bill, and whether it is a subscription (shown with a repeat icon). */
export const billLook = (b: BillItem): { tone: ToneKey; sub?: boolean } =>
  (!b.edited && DEMO_LOOK[b.id]) || { tone: b.tone, sub: b.isSub };

/** Another due day changes neither what is paid nor what is still owed. */
function withDueDay(bill: BillItem, dueDay: number, today: string): BillItem {
  if (dueDay === bill.dueDay) return bill;
  const paidMonth = paidUpTo(bill, today);
  const next: BillItem = { ...bill, dueDay, paidMonth };
  if (bill.since && paidUpTo(next, today) !== paidMonth) next.since = `${monthKey(bill.since)}-01`;
  return billOn(next, today);
}

function saveBill(state: PlannerState, id: string, v: ItemValues["bill"]): PlannerState {
  const today = state.currentDate;
  const old = state.bills.find((b) => b.id === id);
  const look = { name: v.name, initial: [...v.name][0].toUpperCase(), amount: v.amount, isSub: v.sub };
  if (!old) {
    const bill: BillItem = {
      id, ...look, dueLabel: "", dueDay: v.dueDay, paid: false, tone: nextTone(state.bills), since: today,
    };
    return { ...state, bills: [...state.bills, bill] };
  }
  const bill = { ...withDueDay(old, v.dueDay, today), ...look, tone: billLook(old).tone, edited: true };
  return {
    ...state,
    bills: state.bills.map((b) => (b === old ? bill : b)),
    // The Calendar works these out from the bill itself, except those from before it was kept
    calendarEvents: state.calendarEvents.filter(
      (e) => !mirrorsBill(e, old) || monthKey(e.date) < monthKey(today) || e.date < (old.since ?? ""),
    ),
  };
}

/* ---------- Savings jars ---------- */

/** 1, 2.5 or 5 with zeros behind it, the nearest to `n`; never below 5. */
function roundAmount(n: number) {
  const ten = 10 ** Math.floor(Math.log10(Math.max(n, 1)));
  const near = [1, 2.5, 5, 10].reduce((a, b) => (Math.abs(Math.log(n / (b * ten))) < Math.abs(Math.log(n / (a * ten))) ? b : a));
  return Math.max(5, near * ten);
}
/** What the two quick buttons of a jar add: about 1% and 4% of its goal. The demo's jars keep theirs. */
export function jarSteps(jar: SavingsJar): number[] {
  if (/^j\d$/.test(jar.id)) return jar.presets.slice(0, 2);
  return [...new Set([roundAmount(jar.target * 0.01), roundAmount(jar.target * 0.04)])];
}

function saveJar(state: PlannerState, id: string, v: ItemValues["jar"]): PlannerState {
  const old = state.savingsJars.find((j) => j.id === id);
  // The first two stay: the demo's jars show them as their quick buttons
  const presets = [...(old?.presets.slice(0, 2) ?? [25, 100]), v.monthly];
  const own = { ...v, saved: Math.min(v.saved, v.target), presets };
  return old
    ? { ...state, savingsJars: state.savingsJars.map((j) => (j.id === id ? { ...j, ...own } : j)) }
    : { ...state, savingsJars: [...state.savingsJars, { id, subtitle: "", tone: nextTone(state.savingsJars), ...own }] };
}

/* ---------- Birthdays ---------- */

/** 29 for February, so that a leap day can be given. */
export const longestMonth = (month: number) => daysInMonth(`2028-${pad(month)}-01`);

function saveBirthday(state: PlannerState, id: string, v: ItemValues["birthday"], newId: () => string): PlannerState {
  const old = state.birthdays.find((b) => b.id === id);
  const date = nextBirthday(`${pad(v.month)}-${pad(v.day)}`, state.currentDate);
  const year = Number(date.slice(0, 4));
  const turns = v.born === null ? 0 : year - v.born;
  // The same idea keeps its tick, also when it is written twice
  const left = [...(old?.gifts ?? [])];
  const gifts = v.gifts.map((text) => {
    const at = left.findIndex((g) => g.text === text);
    return at < 0 ? { id: newId(), text, done: false } : left.splice(at, 1)[0];
  });
  const { ageUnknown, leapDay, ...rest } = old ?? { id, tone: nextTone(state.birthdays) };
  void [ageUnknown, leapDay];
  const next: BirthdayItem = {
    ...rest,
    name: v.name,
    turns,
    daysLeft: diffDays(state.currentDate, date),
    ...(v.born === null && { ageUnknown: true }),
    ...(v.month === 2 && v.day === 29 && { leapDay: true }),
    dateLabel: "",
    gifts,
  };
  next.dateLabel = birthdayLabel(date, next);
  return {
    ...state,
    birthdays: old ? state.birthdays.map((b) => (b === old ? next : b)) : [...state.birthdays, next],
    calendarEvents: old
      ? state.calendarEvents.filter((e) => !mirrorsBirthday(e, old) || e.date < state.currentDate)
      : state.calendarEvents,
  };
}

/* ---------- Time blocks ---------- */

function saveBlock(state: PlannerState, id: string, v: ItemValues["block"]): PlannerState {
  const block: ScheduleBlock = {
    id,
    title: v.title,
    startMin: v.startMin,
    durationMin: Math.min(v.durationMin, 24 * 60 - v.startMin),
    subtitle: v.place,
    ...(v.place && { location: v.place }),
    tone: CATEGORY_TONE[v.category],
    category: v.category,
  };
  return { ...state, blocks: [...state.blocks, block] };
}

/** The first free hour from now on, on the half hour, or else the last one of the day. */
export function freeStart(plan: ScheduleBlock[], nowMin: number) {
  const last = DAY_END_MIN - 60;
  for (let at = Math.max(DAY_START_MIN, Math.ceil(nowMin / 30) * 30); at < last; at += 30) {
    if (!coveredMinutes(plan, at, at + 60)) return at;
  }
  return last;
}

/* ---------- Tasks and calendar events ---------- */

function saveTask(state: PlannerState, id: string, v: ItemValues["task"]): PlannerState {
  const today = state.currentDate;
  const old = [...state.tasks, ...state.laterTasks].find((t) => t.id === id);
  if (!old) return state;
  const { note, ...rest } = old;
  void note;
  const task = { ...rest, title: v.title, category: v.category, duration: v.duration, ...(v.note && { note: v.note }) };
  // A finished one belongs to today; the others may move to another day
  const from = old.date !== undefined && old.date > today ? old.date : today;
  const moved = !old.done && v.date !== from;
  if (moved) task.date = v.date;
  const change = (list: PlannerState["tasks"]) => list.map((t) => (t.id === id ? task : t));
  if (!moved) return { ...state, tasks: change(state.tasks), laterTasks: change(state.laterTasks) };
  const without = (list: PlannerState["tasks"]) => list.filter((t) => t.id !== id);
  return v.date > today
    ? { ...state, tasks: without(state.tasks), laterTasks: splitByDate([...without(state.laterTasks), task], today).later }
    : { ...state, tasks: [...without(state.tasks), task], laterTasks: without(state.laterTasks) };
}

/** An end kept in the title, as Quick Add once wrote it: "Work (until 17:00)". */
const UNTIL = / \(until ([01]\d|2[0-3]):([0-5]\d)\)$/;

/** Title and length of an event for its form. */
export function eventLength(e: CalendarEvent) {
  const end = e.time && !e.durationMin ? UNTIL.exec(e.title) : null;
  if (!end) return { title: e.title, durationMin: e.durationMin ?? 60 };
  const [h, m] = e.time!.split(":").map(Number);
  const minutes = (Number(end[1]) * 60 + Number(end[2]) - (h * 60 + m) + 1440) % 1440;
  return { title: e.title.replace(UNTIL, ""), durationMin: minutes || 60 };
}

function saveEvent(state: PlannerState, id: string, v: ItemValues["event"]): PlannerState {
  return {
    ...state,
    calendarEvents: state.calendarEvents.map((e) => {
      if (e.id !== id) return e;
      const { time, durationMin, ...rest } = e;
      void [time, durationMin];
      return {
        ...rest,
        title: v.title,
        date: v.date,
        category: v.category,
        tone: v.category === e.category ? e.tone : CATEGORY_TONE[v.category],
        ...(v.time && { time: v.time }),
        ...(v.time && v.durationMin !== 60 && { durationMin: v.durationMin }),
      };
    }),
  };
}

/* ---------- Family, contacts and plants ---------- */

function saveMember(state: PlannerState, id: string, v: ItemValues["member"]): PlannerState {
  return state.family.some((m) => m.id === id)
    ? { ...state, family: state.family.map((m) => (m.id === id ? { ...m, ...v, edited: true } : m)) }
    : { ...state, family: [...state.family, { id, ...v, avatar: "", tone: nextTone(state.family), helpedCount: 0 }] };
}

/** How often the demo's people like a call; anyone else says so in the form, or gets two weeks. */
const DEMO_CALLS: Record<string, number> = { c1: 4, c2: 14, c3: 30, c4: 21, c5: 7 };
export const callEvery = (c: ContactBubble) => c.everyDays ?? DEMO_CALLS[c.id] ?? 14;

function saveContact(state: PlannerState, id: string, { last, ...v }: ItemValues["contact"]): PlannerState {
  const own = { ...v, daysSince: diffDays(last, state.currentDate) };
  return state.contacts.some((c) => c.id === id)
    ? { ...state, contacts: state.contacts.map((c) => (c.id === id ? { ...c, ...own } : c)) }
    : { ...state, contacts: [...state.contacts, { id, tone: nextTone(state.contacts), ...own }] };
}

function savePlant(state: PlannerState, id: string, { last, ...v }: ItemValues["plant"]): PlannerState {
  const plant: PlantItem = { id, ...v, daysUntilWater: v.everyDays - diffDays(last, state.currentDate) };
  return state.plants.some((p) => p.id === id)
    ? { ...state, plants: state.plants.map((p) => (p.id === id ? { ...p, ...plant } : p)) }
    : { ...state, plants: [...state.plants, plant] };
}

/* ---------- Gym exercises ---------- */

function saveExercise(state: PlannerState, id: string, v: ItemValues["exercise"]): PlannerState {
  const old = state.exercises.find((e) => e.id === id);
  // A set ticked today stays ticked
  const sets = Array.from({ length: v.sets }, (_, i) => old?.sets[i] ?? false);
  const own = { name: v.name, detail: v.detail, sets };
  return old
    ? { ...state, exercises: state.exercises.map((e) => (e === old ? { ...e, ...own } : e)) }
    : { ...state, exercises: [...state.exercises, { id, muscles: [], tone: nextTone(state.exercises), ...own }] };
}

/* ---------- Goals and journal entries ---------- */

/** The short name on the mountain follows the title, unless that has not changed. */
const saveGoal = (state: PlannerState, id: string, v: ItemValues["goal"]): PlannerState => ({
  ...state,
  goals: state.goals.map((g) =>
    g.id === id ? { ...g, ...v, shortTitle: v.title === g.title ? g.shortTitle : v.title.slice(0, 14) } : g,
  ),
});

const saveEntry = (state: PlannerState, id: string, v: ItemValues["entry"]): PlannerState => ({
  ...state,
  journalEntries: state.journalEntries.map((e) => (e.id === id ? { ...e, ...v } : e)),
});

/** "Work, #Home" as tags: small letters, each once. */
export const readTags = (text: string) => [
  ...new Set(text.split(",").map((t) => t.trim().replace(/^#/, "").toLowerCase()).filter(Boolean)),
];

const LIST = {
  member: "family", contact: "contacts", plant: "plants", goal: "goals", entry: "journalEntries",
  bill: "bills", jar: "savingsJars", birthday: "birthdays", event: "calendarEvents",
  exercise: "exercises",
} as const;

/** The item a form is for, if it is still there. */
export function itemExists(state: PlannerState, { kind, id }: { kind: ItemKind; id?: string }) {
  if (kind === "budget") return true;
  if (!id || kind === "block") return false;
  const list: { id: string }[] = kind === "task" ? [...state.tasks, ...state.laterTasks] : state[LIST[kind]];
  return list.some((x) => x.id === id);
}

/** Saves a form, or returns null when the item was deleted meanwhile, in another tab or on another device. */
export function saveItem(state: PlannerState, edit: ItemEdit, newId: () => string): PlannerState | null {
  if (edit.id && !itemExists(state, edit)) return null;
  const id = edit.id ?? newId();
  switch (edit.kind) {
    case "bill": return saveBill(state, id, edit.values);
    case "jar": return saveJar(state, id, edit.values);
    case "birthday": return saveBirthday(state, id, edit.values, newId);
    case "block": return saveBlock(state, id, edit.values);
    case "task": return saveTask(state, id, edit.values);
    case "event": return saveEvent(state, id, edit.values);
    case "budget": return { ...state, monthBudget: edit.values.month, dailyBudget: edit.values.day };
    case "member": return saveMember(state, id, edit.values);
    case "contact": return saveContact(state, id, edit.values);
    case "plant": return savePlant(state, id, edit.values);
    case "goal": return saveGoal(state, id, edit.values);
    case "entry": return saveEntry(state, id, edit.values);
    case "exercise": return saveExercise(state, id, edit.values);
  }
}
