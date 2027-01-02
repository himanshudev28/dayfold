/** Rules for the shelf that need no browser: adding, deleting and counting pages. */
import { addDays } from "../dates";
import { demoDay } from "../day";
import type { BookItem, PlannerState } from "../types";

export const MAX_PDF_BYTES = 100 * 1024 * 1024;
/** Deleted books remembered, newest kept: far more than a shelf ever loses. */
export const MAX_REMOVED_BOOKS = 200;

/** A PDF says so near its start, whatever the file is called. */
export const looksLikePdf = (head: Uint8Array) =>
  String.fromCharCode(...head.subarray(0, 1024)).includes("%PDF-");

/** SHA-256 of the file, as hex: the same file is recognised on every device. */
export async function fingerprint(data: ArrayBuffer) {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const titleFromName = (name: string) =>
  name.replace(/\.pdf$/i, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 200) || "Untitled";

export const initialsOf = (title: string) =>
  title.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => [...w][0].toUpperCase()).join("") || "?";

export interface NewBook {
  id: string;
  title: string;
  author: string;
  pages: number;
  status: "reading" | "want";
  fileHash?: string;
  fileSize?: number;
}

/** Puts a new book on the shelf. A book being read is put down for a new one, so there is only one. */
export function addBook(state: PlannerState, input: NewBook): PlannerState {
  const { id, status } = input;
  let seed = 0;
  for (const c of id) seed = (seed * 31 + c.charCodeAt(0)) % 997;
  const book: BookItem = {
    ...input,
    title: input.title.trim().slice(0, 200) || "Untitled",
    author: input.author.trim().slice(0, 200),
    initials: initialsOf(input.title.trim()),
    pages: Math.max(1, Math.round(input.pages) || 1),
    currentPage: 0,
    spineColor: "#3451e8",
    height: 180 + (seed % 40),
  };
  const others =
    status === "reading" ? state.books.map((b) => (b.status === "reading" ? { ...b, status: "want" as const } : b)) : state.books;
  return {
    ...state,
    books: [...others, book],
    bookQueueIds: status === "want" ? [...state.bookQueueIds, id] : state.bookQueueIds,
  };
}

export interface Removed {
  book: BookItem;
  at: number;
  queuedAt: number;
}

/** Takes a book off the shelf and the pile, and remembers that it was deleted. */
export function removeBook(state: PlannerState, id: string): { state: PlannerState; removed: Removed } | null {
  const at = state.books.findIndex((b) => b.id === id);
  if (at < 0) return null;
  return {
    removed: { book: state.books[at], at, queuedAt: state.bookQueueIds.indexOf(id) },
    state: {
      ...state,
      books: state.books.filter((b) => b.id !== id),
      bookQueueIds: state.bookQueueIds.filter((x) => x !== id),
      removedBookIds: [...new Set([...(state.removedBookIds ?? []), id])].slice(-MAX_REMOVED_BOOKS),
    },
  };
}

/** Undo: the book goes back where it was. */
export function restoreBook(state: PlannerState, { book, at, queuedAt }: Removed): PlannerState {
  if (state.books.some((b) => b.id === book.id)) return state;
  const books = [...state.books];
  // Another book may have been started meanwhile: only one is ever being read
  const taken = book.status === "reading" && books.some((b) => b.status === "reading");
  books.splice(Math.min(at, books.length), 0, taken ? { ...book, status: "want" } : book);
  const bookQueueIds = [...state.bookQueueIds];
  if (queuedAt >= 0) bookQueueIds.splice(Math.min(queuedAt, bookQueueIds.length), 0, book.id);
  return { ...state, books, bookQueueIds, removedBookIds: (state.removedBookIds ?? []).filter((x) => x !== book.id) };
}

/** The day a book was finished (YYYY-MM-DD). One without was read in 2026, before the day was kept. */
type Dated = { finishedOn?: string };
const dayRead = (b: BookItem & Dated) => (typeof b.finishedOn === "string" ? b.finishedOn : "2026");
export const readOn = (day: string): Partial<BookItem> & Dated => ({ finishedOn: day });

/** How many books were finished in a year. */
export const readIn = (state: PlannerState, year: string) =>
  state.books.filter((b) => b.status === "read" && dayRead(b).slice(0, 4) === year).length;

/** The demo's finished books, which were seeded without a day. */
const SEEDED_READ = ["bk2", "bk3", "bk4", "bk7", "bk9", "bk10", "bk12", "bk14"];

/** Whether a day of its own was kept for the book. */
export const hasReadDay = (b: BookItem & Dated) => typeof b.finishedOn === "string";

/**
 * The day to name on a finished book's sheet. For the demo's seeded ones it is
 * only shown, never saved: a month apart, back from the day the demo was made.
 * They count towards that year's goal, so one that would fall before it is left unnamed.
 * `demo` is the store's flag. It is off unless asked for, so that a caller which
 * forgets it can never give a signed-in planner a made-up day.
 */
export function finishedDay(state: PlannerState, book: BookItem & Dated, demo = false): string | undefined {
  if (typeof book.finishedOn === "string") return book.finishedOn;
  const made = demo ? demoDay(state) : null;
  const at = SEEDED_READ.indexOf(book.id);
  if (!made || at < 0) return undefined;
  const day = addDays(made, -30 * (at + 1));
  return day.slice(0, 4) === made.slice(0, 4) ? day : undefined;
}

/** Books that became read without a day of their own, as the drawer's status buttons leave them. */
export const newlyRead = (before: BookItem[], now: BookItem[]) =>
  now.filter(
    (b) => b.status === "read" && before.some((x) => x.id === b.id && x.status !== "read" && dayRead(x) === dayRead(b)),
  );

const finished = (b: BookItem, on: string): BookItem => ({ ...b, status: "read", currentPage: b.pages, ...readOn(on) });

export function finishBook(state: PlannerState, id: string): PlannerState {
  return {
    ...state,
    books: state.books.map((b) => (b.id === id ? finished(b, state.currentDate) : b)),
    bookQueueIds: state.bookQueueIds.filter((x) => x !== id),
  };
}

/** The current book is done and the first in the pile is taken up, where it was left. */
export function finishCurrent(state: PlannerState): PlannerState {
  const current = state.books.find((b) => b.status === "reading");
  if (!current) return state;
  const nextId = state.bookQueueIds[0];
  return {
    ...state,
    books: state.books.map((b) => {
      if (b.id === current.id) return finished(b, state.currentDate);
      if (b.id === nextId) return { ...b, status: "reading" };
      return b;
    }),
    bookQueueIds: state.bookQueueIds.slice(1),
  };
}

/**
 * Pages read after turning from one page to another. Only reading on counts:
 * the next page, from somewhere already read. Jumping ahead, even followed by
 * page turns there, changes nothing.
 */
export function pagesRead(read: number, from: number, to: number) {
  return to === from + 1 && from <= Math.max(1, read) ? Math.max(read, to) : read;
}

/**
 * The page to open at: where this device stopped, unless more has been read
 * elsewhere since, or the book was put back to an earlier page to read again.
 */
export function resumeAt(pages: number, read: number, at?: number, readThen = 0) {
  const page = at === undefined || read < readThen || (read > readThen && read > at) ? read : at;
  return Math.max(1, Math.min(pages, page || 1));
}
