/**
 * The person's own content that has no older home, as kept in data/extras:
 * reading goals and history, focus minutes per task, and the Yoga, Home
 * workout, meal and flashcard lists. Pure. As with prefs, the stored document
 * is held as it came and only what changed is written.
 */
import { weave, type Doc, type Json } from "./cloud/merge";
import { cut, isMap, keptDoc, type KeptDoc } from "./prefs";
import type { FlashcardItem } from "./types";

export interface Move {
  id: string;
  name: string;
  seconds?: number;
  reps?: number;
  sets?: number;
  restSec?: number;
  kg?: number;
  pic?: string;
}

export interface Meal {
  id: string;
  name: string;
  ingredients: string[];
}

/** Date (YYYY-MM-DD) to pages. */
export type PagesRead = Record<string, number>;
/** Date to task id to minutes. */
export type FocusByTask = Record<string, Record<string, number>>;

export interface ExtrasLists {
  yoga: Move[];
  home: Move[];
  meals: Meal[];
  cards: FlashcardItem[];
}

export interface Extras extends ExtrasLists {
  language: string;
  /** What the person calls their gym workout. */
  gymName: string;
  booksGoal: number | null;
  pagesGoal: number | null;
  pagesRead: PagesRead;
  focusByTask: FocusByTask;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

const text = (v: unknown) => (typeof v === "string" ? v : "");
const label = (v: unknown) => cut(text(v).trim());
const positive = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined);
const goal = (v: unknown) => (positive(v) === undefined ? null : Math.round(v as number) || null);

/* Amounts above zero, by a key that is accepted; the rest is left out */
function amounts(v: unknown, accepts: (key: string) => boolean = () => true): Record<string, number> {
  if (!isMap(v)) return {};
  return Object.fromEntries(
    Object.entries(v).flatMap(([key, n]) => (accepts(key) && positive(n) ? [[key, n as number]] : [])),
  );
}
const isDate = (key: string) => DATE.test(key);

function focusMap(v: unknown): FocusByTask {
  if (!isMap(v)) return {};
  return Object.fromEntries(
    Object.entries(v).flatMap(([date, tasks]) => {
      const found = amounts(tasks);
      return isDate(date) && Object.keys(found).length ? [[date, found]] : [];
    }),
  );
}

function move(item: Doc, id: string): Move | null {
  const name = text(item.name);
  if (!name) return null;
  const out: Move = { id, name };
  for (const key of ["seconds", "reps", "sets", "restSec", "kg"] as const) {
    const n = positive(item[key]);
    if (n !== undefined) out[key] = n;
  }
  if (typeof item.pic === "string" && item.pic) out.pic = item.pic;
  return out;
}

const READ: { [K in keyof ExtrasLists]: (item: Doc, id: string) => ExtrasLists[K][number] | null } = {
  yoga: move,
  home: move,
  meals: (item, id) =>
    text(item.name)
      ? {
          id,
          name: text(item.name),
          ingredients: Array.isArray(item.ingredients)
            ? item.ingredients.filter((x): x is string => typeof x === "string")
            : [],
        }
      : null,
  cards: (item, id) =>
    text(item.prompt) && text(item.answer)
      ? { id, prompt: text(item.prompt), hint: text(item.hint), answer: text(item.answer) }
      : null,
};

/* The fields this version knows. One of them that an edit leaves out is gone; any other stays */
const KNOWN: Record<keyof ExtrasLists, string[]> = {
  yoga: ["id", "name", "seconds", "reps", "sets", "restSec", "kg", "pic"],
  home: ["id", "name", "seconds", "reps", "sets", "restSec", "kg", "pic"],
  meals: ["id", "name", "ingredients"],
  cards: ["id", "prompt", "hint", "answer"],
};

/* A list as stored: { items: { id: item }, order: [] }, so two devices changing different items never collide */
function stored(value: Json | undefined) {
  const list = isMap(value) ? value : {};
  const items = isMap(list.items) ? list.items : {};
  const order = Array.isArray(list.order)
    ? list.order.filter((id): id is string => typeof id === "string" && Object.hasOwn(items, id))
    : [];
  return { items, order: weave(order, Object.keys(items).sort()) };
}

function readList<K extends keyof ExtrasLists>(lists: Doc, key: K): ExtrasLists[K] {
  const { items, order } = stored(lists[key]);
  return order.flatMap((id) => {
    const item = items[id];
    const found = isMap(item) ? READ[key](item, id) : null;
    return found ? [found] : [];
  }) as ExtrasLists[K];
}

export function readExtras(doc: unknown): Extras {
  const { set, lists } = keptDoc(doc);
  return {
    language: label(set.language),
    gymName: label(set.gymName),
    booksGoal: goal(set.booksGoal),
    pagesGoal: goal(set.pagesGoal),
    pagesRead: amounts(set.pagesRead, isDate),
    focusByTask: focusMap(lists.focusByTask),
    yoga: readList(lists, "yoga"),
    home: readList(lists, "home"),
    meals: readList(lists, "meals"),
    cards: readList(lists, "cards"),
  };
}

export type ExtrasChoices = Pick<Extras, "language" | "gymName" | "booksGoal" | "pagesGoal">;

/** Sets the names and goals given. A blank name or a goal of nothing takes it back. */
export function writeChoices(doc: unknown, patch: Partial<ExtrasChoices>): KeptDoc {
  const out = keptDoc(doc);
  for (const key of ["language", "gymName", "booksGoal", "pagesGoal"] as const) {
    if (!(key in patch)) continue;
    const value = key === "language" || key === "gymName" ? label(patch[key]) : goal(patch[key]);
    if (value) out.set[key] = value;
    else delete out.set[key];
  }
  return out;
}

/**
 * The document with one list as it now is. Items this version cannot read stay,
 * as do fields it does not know on the items it keeps. An entry the reader
 * would hide (a blank name) is not stored; what was there before it stays.
 */
export function writeList<K extends keyof ExtrasLists>(doc: unknown, key: K, next: ExtrasLists[K]): KeptDoc {
  const out = keptDoc(doc);
  const before = stored(out.lists[key]);
  const items: Doc = {};
  for (const [id, item] of Object.entries(before.items)) {
    if (!isMap(item) || !READ[key](item, id)) items[id] = item;
  }
  for (const entry of next) {
    const old = before.items[entry.id];
    const unknown = isMap(old) ? Object.entries(old).filter(([k]) => !KNOWN[key].includes(k)) : [];
    const known = Object.entries(entry).filter(([, v]) => v !== undefined);
    const item = Object.fromEntries([...unknown, ...known]) as Doc;
    if (READ[key](item, entry.id)) items[entry.id] = item;
    else if (old !== undefined) items[entry.id] = old;
  }
  const order = [...new Set(next.map((entry) => entry.id))].filter((id) => Object.hasOwn(items, id));
  out.lists[key] = { items, order: weave(order, Object.keys(items).sort()) };
  return out;
}

/* One amount moved up or down, never below nothing; nothing is left out */
function bump(map: Json | undefined, key: string, by: number): Doc {
  const out: Doc = isMap(map) ? { ...map } : {};
  const total = (positive(out[key]) ?? 0) + by;
  if (total > 0) out[key] = total;
  else delete out[key];
  return out;
}

/** Pages read on a day; a negative number takes them back. */
export function addPages(doc: unknown, date: string, pages: number): KeptDoc {
  const out = keptDoc(doc);
  if (isDate(date) && Number.isFinite(pages)) out.set.pagesRead = bump(out.set.pagesRead, date, Math.round(pages));
  return out;
}

/** Focus minutes on a task on a day. Only the leading window may credit them. */
export function addFocusMinutes(doc: unknown, date: string, taskId: string, minutes: number): KeptDoc {
  const out = keptDoc(doc);
  if (!isDate(date) || !taskId || !Number.isFinite(minutes)) return out;
  const days: Doc = isMap(out.lists.focusByTask) ? { ...out.lists.focusByTask } : {};
  const day = bump(days[date], taskId, Math.round(minutes));
  if (Object.keys(day).length) days[date] = day;
  else delete days[date];
  out.lists.focusByTask = days;
  return out;
}

/*
 * Merging. These totals are only added to or taken from, so what each device
 * added counts, as for a day's water and steps in cloud/merge.ts (DAY_TOTALS):
 * a missing amount is 0, and a side that did not change gives way to the other.
 */
function mergeAmounts(base: unknown, local: unknown, server: unknown): Record<string, number> {
  const [b, l, s] = [amounts(base), amounts(local), amounts(server)];
  const out: Record<string, number> = {};
  for (const key of new Set([...Object.keys(l), ...Object.keys(s)])) {
    const [was, mine, theirs] = [b[key] ?? 0, l[key] ?? 0, s[key] ?? 0];
    const total = mine === was ? theirs : theirs === was ? mine : Math.max(0, theirs + mine - was);
    if (total) out[key] = total;
  }
  return out;
}

export function mergePagesRead(base: unknown, local: unknown, server: unknown): PagesRead | undefined {
  const out = mergeAmounts(base, local, server);
  return Object.keys(out).length ? out : undefined;
}

export function mergeFocusByTask(base: unknown, local: unknown, server: unknown): FocusByTask | undefined {
  const [b, l, s] = [focusMap(base), focusMap(local), focusMap(server)];
  const out: FocusByTask = {};
  for (const date of new Set([...Object.keys(l), ...Object.keys(s)])) {
    const day = mergeAmounts(b[date], l[date], s[date]);
    if (Object.keys(day).length) out[date] = day;
  }
  return Object.keys(out).length ? out : undefined;
}
