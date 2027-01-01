/**
 * Turning the page of a book, and the count of pages read that day. Pure, for
 * the store's `change`.
 */
import { addPagesRead, extrasOf, removePagesRead } from "../planner-docs";
import type { BookItem, PlannerState } from "../types";

/**
 * The furthest page already counted. Reading up to it again counts nothing, so
 * a page turned back and forward is not read twice.
 */
export const markOf = (book: BookItem) => Math.max(book.currentPage, Math.min(book.pages, book.readTo || 0));

const clamp = (book: BookItem, page: number) => Math.max(0, Math.min(book.pages, Math.round(page)));

const put = (state: PlannerState, book: BookItem, patch: Partial<BookItem>): PlannerState => ({
  ...state,
  books: state.books.map((b) => (b === book ? { ...b, ...patch } : b)),
});

/**
 * Puts a book at `page`. Pages past the furthest one reached count for today. A
 * turn back from there is a correction: it takes back what was counted today,
 * never more than that, and what it takes back can be counted again.
 */
export function turnTo(state: PlannerState, bookId: string, page: number): PlannerState {
  const book = state.books.find((b) => b.id === bookId);
  if (!book || !Number.isFinite(page)) return state;
  const to = clamp(book, page);
  const from = book.currentPage;
  if (to === from) return state;
  const day = state.currentDate;
  const mark = markOf(book);
  if (to > from) {
    const next = put(state, book, { currentPage: to, readTo: Math.max(mark, to) });
    return addPagesRead(next, day, Math.max(0, to - mark));
  }
  // Behind the mark already, the pages here are not in today's count
  const back = from >= mark ? Math.min(from - to, extrasOf(state).pagesRead[day] ?? 0) : 0;
  return removePagesRead(put(state, book, { currentPage: to, readTo: mark - back }), day, back);
}

/**
 * Counts what the PDF reader read: it turns pages through the store, from
 * `from`. Pages another window has counted meanwhile are behind the mark.
 */
export function countRead(state: PlannerState, bookId: string, from: number): PlannerState {
  const book = state.books.find((b) => b.id === bookId);
  if (!book) return state;
  const mark = Math.max(from, book.readTo || 0);
  if (book.currentPage <= mark) return state;
  return addPagesRead(put(state, book, { readTo: book.currentPage }), state.currentDate, book.currentPage - mark);
}

/** What one turn forward wrote, so that Undo can take back exactly that. */
export interface Turned {
  bookId: string;
  from: number;
  to: number;
  day: string;
  /** The furthest page counted before the turn. */
  mark: number;
}

/** The turn `turnTo` would make, or null when the page would not go up. */
export function turnedBy(state: PlannerState, bookId: string, page: number): Turned | null {
  const book = state.books.find((b) => b.id === bookId);
  if (!book) return null;
  const to = clamp(book, page);
  return to > book.currentPage ? { bookId, from: book.currentPage, to, day: state.currentDate, mark: markOf(book) } : null;
}

/**
 * Undo: what the turn counted, and still does, comes off its day; the book goes
 * back unless it has been turned since.
 */
export function undoTurn(state: PlannerState, { bookId, from, to, day, mark }: Turned): PlannerState {
  const book = state.books.find((b) => b.id === bookId);
  // Turned back since, part of it is off the count already
  const held = Math.max(0, Math.min(to, book ? markOf(book) : to) - mark);
  let next = state;
  if (book?.currentPage === to) next = put(state, book, { currentPage: from, readTo: mark });
  else if (book && held && markOf(book) <= to) next = put(state, book, { readTo: mark });
  return removePagesRead(next, day, held);
}
