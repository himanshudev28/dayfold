/** A book's own details, as the person edits them. Pure. */
import { initialsOf } from "../books/model";
import type { BookItem, PlannerState, ToneKey } from "../types";

export const COVER_TONES: { tone: ToneKey; name: string }[] = [
  { tone: "blue", name: "Blue" },
  { tone: "sky", name: "Sky" },
  { tone: "green", name: "Green" },
  { tone: "sun", name: "Yellow" },
  { tone: "coral", name: "Coral" },
  { tone: "pink", name: "Pink" },
  { tone: "violet", name: "Violet" },
  { tone: "ink", name: "Ink" },
];

/** The colour the person chose, or `fallback` when there is none this version knows. */
export const coverTone = (book: BookItem, fallback: ToneKey): ToneKey =>
  COVER_TONES.some((c) => c.tone === book.coverTone) ? book.coverTone! : fallback;

export interface BookDetails {
  title: string;
  author: string;
  pages: number;
  /** Left out when no colour was chosen. */
  coverTone?: ToneKey;
}

const MAX_PAGES = 100_000;

/**
 * Writes the details. A blank title or a page count that is not one leaves the
 * old value. A finished book stays finished; no pages are counted as read.
 */
export function editBook(state: PlannerState, id: string, input: BookDetails): PlannerState {
  const book = state.books.find((b) => b.id === id);
  if (!book) return state;
  const title = input.title.trim().slice(0, 200) || book.title;
  const pages =
    Number.isFinite(input.pages) && input.pages >= 1 ? Math.min(MAX_PAGES, Math.round(input.pages)) : book.pages;
  const next: BookItem = {
    ...book,
    title,
    author: input.author.trim().slice(0, 200),
    initials: title === book.title ? book.initials : initialsOf(title),
    pages,
    currentPage: book.status === "read" ? pages : Math.min(book.currentPage, pages),
    ...(input.coverTone && { coverTone: input.coverTone }),
  };
  if (JSON.stringify(next) === JSON.stringify(book)) return state;
  return { ...state, books: state.books.map((b) => (b === book ? next : b)) };
}
