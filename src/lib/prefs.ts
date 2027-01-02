/**
 * The choices a person makes about the planner, as kept in data/prefs. Pure.
 * The stored document is held as it came: reading never trusts it, and writing
 * changes only what was chosen, so keys and values a later version adds survive.
 */
import type { Doc, Json } from "./cloud/merge";

export type Look = "light" | "dark" | "auto";
export type AccentId = "blue" | "violet" | "teal" | "green" | "rose" | "amber";
/** 0 is Sunday, 1 Monday, 6 Saturday, as `Date.getDay` counts. */
export type WeekStart = 0 | 1 | 6;
export type Lead = 45 | 60 | 90;

export interface AccentColors {
  /** Links, icons and rings on the page (--dl-primary). */
  primary: string;
  /** The stronger shade of it (--dl-primary-2). */
  primary2: string;
  /** A pale wash behind chips (--dl-primary-soft). */
  soft: string;
  /** A filled button, and the text on it. */
  fill: string;
  fillHover: string;
  onFill: string;
}

const accent = (
  label: string,
  [primary, primary2, soft]: string[],
  [darkPrimary, darkPrimary2, darkSoft, darkFill, darkHover]: string[],
): { label: string; light: AccentColors; dark: AccentColors } => ({
  label,
  light: { primary, primary2, soft, fill: primary, fillHover: primary2, onFill: "#ffffff" },
  // Text on a dark page needs a paler shade than a button under a white label
  dark: { primary: darkPrimary, primary2: darkPrimary2, soft: darkSoft, fill: darkFill, fillHover: darkHover, onFill: "#ffffff" },
});

/** "blue" is the look the planner has always had. */
export const ACCENTS: Record<AccentId, { label: string; light: AccentColors; dark: AccentColors }> = {
  blue: accent("Blue", ["#3451e8", "#2238c2", "#e8ecff"], ["#5f78ff", "#8a9dff", "#222c58", "#4560f0", "#3451e8"]),
  violet: accent("Violet", ["#6d3fd6", "#552bb5", "#efeaff"], ["#a48dff", "#bba9ff", "#2a2453", "#6d4ae0", "#5b38cc"]),
  teal: accent("Teal", ["#0b7285", "#095a69", "#dff4f7"], ["#35c2d6", "#6fd5e4", "#11333d", "#0b7285", "#095a69"]),
  green: accent("Green", ["#087a52", "#066040", "#e0f6ec"], ["#2cc38e", "#5fd6ab", "#14352f", "#087a52", "#066040"]),
  rose: accent("Rose", ["#c2255c", "#9c1a48", "#ffe6ee"], ["#f783ac", "#faa2c1", "#3a1f30", "#c2255c", "#a61e4d"]),
  amber: accent("Amber", ["#a84f00", "#8a4000", "#fff0dd"], ["#f0a04b", "#f6b878", "#39280f", "#a84f00", "#8a4000"]),
};

export interface Prefs {
  look: Look;
  accent: AccentId;
  /** Planning hours, in minutes from 00:00. */
  dayFrom: number;
  dayTo: number;
  weekStart: WeekStart;
  /** Minutes before a block that its reminder comes. */
  lead: Lead;
  hiddenPages: string[];
  hiddenCards: string[];
  /** The stat tiles to show; null means all of them. */
  tiles: string[] | null;
  /** Absent: the account's name. */
  name?: string;
  /** Absent: the account's picture. "": none. Otherwise a small data: picture. */
  photo?: string;
}

export const DEFAULT_PREFS: Prefs = {
  look: "light",
  accent: "blue",
  dayFrom: 9 * 60,
  dayTo: 21 * 60,
  weekStart: 1,
  lead: 45,
  hiddenPages: [],
  hiddenCards: [],
  tiles: null,
};

export const ALWAYS_SHOWN = ["today", "settings"];

/** The cards of Today that can be hidden (`hiddenCards`), in the order they show. */
export const TODAY_CARDS = [
  { id: "list", label: "Today's list" },
  { id: "focus", label: "Focus timer" },
  { id: "attention", label: "Needs attention" },
  { id: "habits", label: "Habits" },
  { id: "mood", label: "How are you today?" },
  { id: "week", label: "This week" },
] as const;
export type TodayCardId = (typeof TODAY_CARDS)[number]["id"];
/** The stat tiles (`tiles`), each with the page it belongs to. */
export const TODAY_TILES = [
  { id: "water", label: "Water", page: "health" },
  { id: "steps", label: "Steps", page: "health" },
  { id: "reading", label: "Reading", page: "library" },
  { id: "money", label: "Left today", page: "money" },
  { id: "coming", label: "Coming up", page: "plans" },
] as const;
export type TodayTileId = (typeof TODAY_TILES)[number]["id"];
export const MAX_NAME = 60;
/** At most `max` characters, never half of an emoji. */
export const cut = (s: string, max = MAX_NAME) => Array.from(s).slice(0, max).join("");
/** Characters. The whole document has to stay far below Firestore's 1 MiB. */
export const MAX_PHOTO = 150_000;
const PHOTO = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

/** data/prefs or data/extras. `kept` is what stops an older window emptying it. */
export interface KeptDoc extends Doc {
  kept: number;
  set: Doc;
  lists: Doc;
}

export const isMap = (v: unknown): v is Doc => typeof v === "object" && v !== null && !Array.isArray(v);

/** Whatever was stored, as a document that is safe to change and send. */
export function keptDoc(stored: unknown): KeptDoc {
  const doc = isMap(stored) ? stored : {};
  return {
    kept: 1,
    set: isMap(doc.set) ? { ...doc.set } : {},
    lists: isMap(doc.lists) ? { ...doc.lists } : {},
  };
}

const oneOf = <T extends Json>(allowed: readonly T[]) => (v: unknown) =>
  (allowed as readonly unknown[]).includes(v) ? (v as T) : undefined;
const minute = (v: unknown) =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 24 * 60 ? v : undefined;
const ids = (v: unknown) =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && x !== ""))] : undefined;

/* What each key may hold; anything else reads as not set */
const FIELDS: { [K in keyof Prefs]-?: (v: unknown) => Prefs[K] | undefined } = {
  look: oneOf<Look>(["light", "dark", "auto"]),
  accent: oneOf(Object.keys(ACCENTS) as AccentId[]),
  dayFrom: minute,
  dayTo: minute,
  weekStart: oneOf<WeekStart>([0, 1, 6]),
  lead: oneOf<Lead>([45, 60, 90]),
  hiddenPages: (v) => ids(v)?.filter((id) => !ALWAYS_SHOWN.includes(id)),
  hiddenCards: ids,
  tiles: ids,
  name: (v) => (typeof v === "string" && v.trim() ? cut(v.trim()) : undefined),
  photo: (v) =>
    typeof v === "string" && (v === "" || (v.length <= MAX_PHOTO && PHOTO.test(v))) ? v : undefined,
};

export function readPrefs(stored: unknown): Prefs {
  const { set } = keptDoc(stored);
  const out: Record<string, unknown> = { ...DEFAULT_PREFS, hiddenPages: [], hiddenCards: [] };
  for (const [key, read] of Object.entries(FIELDS)) {
    const value = read(set[key]);
    if (value !== undefined) out[key] = value;
  }
  const prefs = out as unknown as Prefs;
  // Hours that leave no day to plan
  if (prefs.dayFrom >= prefs.dayTo) [prefs.dayFrom, prefs.dayTo] = [DEFAULT_PREFS.dayFrom, DEFAULT_PREFS.dayTo];
  return prefs;
}

/**
 * The document with these choices made. `undefined`, a blank name and `tiles:
 * null` take a choice back; a value that is not allowed changes nothing, and
 * neither do planning hours that would leave no day to plan.
 */
export function writePrefs(stored: unknown, patch: Partial<Prefs>): KeptDoc {
  const doc = keptDoc(stored);
  for (const [key, value] of Object.entries(patch)) {
    if (!Object.hasOwn(FIELDS, key)) continue;
    if (value === undefined || value === null || (key === "name" && String(value).trim() === "")) {
      delete doc.set[key];
      continue;
    }
    const read = FIELDS[key as keyof Prefs](value);
    if (read !== undefined) doc.set[key] = read;
  }
  const from = minute(doc.set.dayFrom) ?? DEFAULT_PREFS.dayFrom;
  const to = minute(doc.set.dayTo) ?? DEFAULT_PREFS.dayTo;
  if (("dayFrom" in patch || "dayTo" in patch) && from >= to) {
    const before = keptDoc(stored).set;
    for (const key of ["dayFrom", "dayTo"]) {
      if (before[key] === undefined) delete doc.set[key];
      else doc.set[key] = before[key];
    }
  }
  return doc;
}
