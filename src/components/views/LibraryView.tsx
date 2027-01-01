"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { AnimatePresence, Reorder, motion, useDragControls } from "framer-motion";
import { BookMarked, BookOpen, CalendarDays, Check, Flame, GripVertical, Layers, Play, Plus, Trash2 } from "lucide-react";
import { usePlanner } from "@/lib/store";
import { hasReadDay, newlyRead, readIn, readOn } from "@/lib/books/model";
import { demoDay } from "@/lib/day";
import { addDays, diffDays, fromKey } from "@/lib/dates";
import { readingHistory } from "@/lib/library/charts";
import { coverTone } from "@/lib/library/details";
import { goalsOf } from "@/lib/library/goals";
import { countRead, markOf, turnTo, turnedBy, undoTurn } from "@/lib/library/pages";
import { removePagesRead } from "@/lib/planner-docs";
import type { BookItem } from "@/lib/types";
import { triggerBurst } from "@/components/shared/ConfettiBurst";
import {
  BookCover,
  BookDetailDrawer,
  CARD,
  CardHead,
  CountUp,
  StatTile,
  bookLook,
  toneGradient,
  ViewRoot,
} from "@/components/shared/Drawers";
import { BookFile } from "@/components/books/BookFile";
import { EmptyLine } from "@/components/shared/EmptyLine";
import { DeleteBookDialog } from "@/components/books/DeleteBookDialog";
import { LanguageCard } from "@/components/library/LanguageCard";
import { ReadingGoal, shortDay, weekday } from "@/components/library/ReadingGoal";
import { TwelveWeeks } from "@/components/library/ReadingHistory";
import { SceneBanner } from "@/components/scene/SceneBanner";
import { LibraryMotif } from "@/components/scene/motifs/library";

// Nothing about PDFs is downloaded until one of these is opened
const AddBookDialog = dynamic(() => import("@/components/books/AddBookDialog"));
const Reader = dynamic(() => import("@/components/books/Reader"));

/** Books the demo finished in 2026 that are no longer on its shelf. */
const READ_BEFORE = 14;

const SHELF_FILTERS = ["all", "read", "reading", "want"] as const;
type ShelfFilter = (typeof SHELF_FILTERS)[number];

/** Cover, title and buttons of a book in the pile. */
function PileBook({ book: b, onStart, onDelete }: { book: BookItem; onStart: () => void; onDelete: () => void }) {
  return (
    <>
      <div
        className="w-[32px] shrink-0 transition-transform duration-300 group-hover:-rotate-6"
        onDragStart={(e) => e.preventDefault()}
      >
        <BookCover book={b} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-[13.5px] leading-tight font-semibold sm:line-clamp-1">{b.title}</p>
        <p className="truncate text-[12px] text-[var(--dl-ink-3)]">
          {b.author} · {b.pages}p
        </p>
      </div>
      <button
        type="button"
        aria-label={`Start reading ${b.title}`}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          triggerBurst(e, "Page one", 700);
          onStart();
        }}
        className="dl-btn dl-btn-ghost dl-btn-sm shrink-0"
      >
        <Play className="h-3 w-3" />
        <span className="hidden sm:inline">Start</span>
      </button>
      <button
        type="button"
        aria-label={`Delete ${b.title}`}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={onDelete}
        className="flex h-8 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg sm:w-8 text-[var(--dl-ink-3)] opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 hover:text-[var(--dl-coral)] pointer-coarse:opacity-100"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </>
  );
}

/** Reorderable row: a mouse drags it from anywhere, a finger only by the grip so the page still scrolls. */
function QueuedBook({
  book: b,
  place,
  onStart,
  onStep,
  onDelete,
}: {
  book: BookItem;
  place: number;
  onStart: () => void;
  onDelete: () => void;
  onStep: (step: -1 | 1) => void;
}) {
  const controls = useDragControls();
  return (
    <Reorder.Item
      as="li"
      value={b.id}
      dragListener={false}
      dragControls={controls}
      tabIndex={0}
      aria-label={`${place}. ${b.title}. Use the up and down arrow keys to move it`}
      onPointerDown={(e: React.PointerEvent) => {
        if (e.pointerType === "mouse" && e.button === 0) controls.start(e);
      }}
      onKeyDown={(e: React.KeyboardEvent) => {
        if (e.target !== e.currentTarget || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
        e.preventDefault();
        onStep(e.key === "ArrowUp" ? -1 : 1);
      }}
      whileDrag={{ scale: 1.02, boxShadow: "0 16px 32px -18px rgba(14,21,48,0.5)" }}
      className="group flex min-h-[64px] cursor-grab items-center gap-2 py-2 sm:gap-3 rounded-xl bg-[var(--dl-surface)] px-2 transition-colors select-none hover:bg-[var(--dl-surface-2)] active:cursor-grabbing"
    >
      <span className="w-4 shrink-0 text-center text-[12px] font-semibold text-[var(--dl-ink-3)] tabular-nums group-hover:hidden">
        {place}
      </span>
      <span
        className="hidden shrink-0 touch-none text-[var(--dl-ink-3)] group-hover:block pointer-coarse:block"
        onPointerDown={(e) => {
          if (e.pointerType !== "mouse") controls.start(e);
        }}
      >
        <GripVertical className="h-4 w-4" />
      </span>
      <PileBook book={b} onStart={onStart} onDelete={onDelete} />
    </Reorder.Item>
  );
}

export function LibraryView() {
  const {
    state,
    owner,
    demo,
    change,
    showToast,
    dismissToast,
    updateBook,
    finishCurrentBook,
    startQueuedBook,
    reorderBookQueue,
    todayKey,
  } = usePlanner();
  const year = todayKey.slice(0, 4);
  const daysLeft = diffDays(todayKey, `${year}-12-31`) + 1;
  const [filter, setFilter] = useState<ShelfFilter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [readId, setReadId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [adding, setAdding] = useState<{ file?: File } | null>(null);
  const [over, setOver] = useState(false);

  const reading = state.books.find((b) => b.status === "reading");
  const book: BookItem = reading ??
    state.books[0] ?? {
      id: "",
      title: "No book yet",
      author: "",
      initials: "",
      pages: 1,
      currentPage: 0,
      status: "want",
      spineColor: "#3451e8",
      height: 140,
    };
  const pagesLeft = book.pages - book.currentPage;
  const progress = (book.currentPage / Math.max(1, book.pages)) * 100;
  const chapter = Math.max(1, Math.round((book.currentPage / book.pages) * 24));
  const goals = goalsOf(state, demo);
  /** Pages a day to reckon with: the person's goal, or the demo's pace. */
  const pace = goals.pages;
  const doneBy = fromKey(addDays(todayKey, pace ? Math.ceil(pagesLeft / pace) : 0));
  const history = readingHistory(state, todayKey, demo);

  // The demo's shelf belongs to the year it was made in, whichever that is.
  // A signed-in planner that began as the demo counts only the books it holds.
  const demoYear = demo ? demoDay(state)?.slice(0, 4) : undefined;
  // Its finished books carry no day, which counts as 2026 unless the demo is newer
  const undated = year === "2026" ? 0 : state.books.filter((b) => b.status === "read" && !hasReadDay(b)).length;
  const readCount = readIn(state, year) + (demoYear === year ? READ_BEFORE + undated : 0);
  /* The drawer marks a book read without saying when: its day is noted here, for the goal */
  const seen = useRef({ owner, books: state.books });
  useEffect(() => {
    // Another person's planner is not a change to this one
    if (seen.current.owner === owner) {
      for (const b of newlyRead(seen.current.books, state.books)) updateBook(b.id, readOn(todayKey));
    }
    seen.current = { owner, books: state.books };
  }, [owner, state.books, todayKey, updateBook]);

  const logTen = (e: React.MouseEvent) => {
    const turned = turnedBy(state, book.id, book.currentPage + 10);
    if (!turned) return;
    triggerBurst(e, "+10 pages", 680);
    change((s) => turnTo(s, turned.bookId, turned.to));
    const pages = turned.to - turned.from;
    showToast({
      title: `${pages} ${pages === 1 ? "page" : "pages"} logged`,
      subtitle: book.title,
      tone: "blue",
      icon: "check",
      action: {
        label: "Undo",
        run: () => {
          change((s) => undoTurn(s, turned));
          dismissToast?.();
        },
      },
    });
  };

  const finish = (e: React.MouseEvent) => {
    triggerBurst(e, "Finished!", 840);
    // Pages counted once already, before a turn back, are not read again
    const left = book.pages - markOf(book);
    const day = state.currentDate;
    change((s) => turnTo(s, book.id, book.pages));
    finishCurrentBook();
    if (left <= 0) return;
    showToast({
      title: "Book finished!",
      subtitle: `${left} ${left === 1 ? "page" : "pages"} counted for today.`,
      tone: "violet",
      icon: "sparkle",
      action: {
        label: "Don't count",
        run: () => {
          change((s) => removePagesRead(s, day, left));
          dismissToast?.();
        },
      },
    });
  };

  /* The reader turns pages through the store, so what it added is counted when it closes */
  const readFrom = useRef<{ id: string; page: number } | null>(null);
  const read = (id: string) => {
    readFrom.current = { id, page: state.books.find((b) => b.id === id)?.currentPage ?? 0 };
    setReadId(id);
  };
  useEffect(() => {
    const from = readFrom.current;
    if (readId || !from) return;
    readFrom.current = null;
    change((s) => countRead(s, from.id, from.page));
  }, [readId, change]);

  const count = (f: ShelfFilter) => (f === "all" ? state.books.length : state.books.filter((b) => b.status === f).length);
  const shelf = state.books.filter((b) => filter === "all" || b.status === filter);

  const queue = state.bookQueueIds
    .map((id) => state.books.find((b) => b.id === id))
    .filter((b): b is BookItem => Boolean(b));
  // Wanted books the queue doesn't hold, such as one put down when another was started
  const setAside = state.books.filter((b) => b.status === "want" && !state.bookQueueIds.includes(b.id));
  const pile = [...queue, ...setAside];
  const pilePages = pile.reduce((s, b) => s + b.pages, 0);
  const openBook = state.books.find((b) => b.id === openId) ?? null;
  const doomed = state.books.find((b) => b.id === deleteId);
  /** No book of one's own yet: one line in place of the shelf and the pile. */
  const bare = !demo && state.books.length === 0;

  /* The first book takes the line that asked for it away, so focus moves on to the shelf's button */
  const askedWhenBare = useRef(false);
  const shelfAdd = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // The dialog can close before the book is on the shelf, so wait for both
    if (adding || bare || !askedWhenBare.current) return;
    askedWhenBare.current = false;
    if (document.activeElement === document.body) shelfAdd.current?.focus({ preventScroll: true });
  }, [adding, bare]);

  /* A PDF dropped on the shelf, or on the line that stands in for it */
  const dropZone = {
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes("Files")) return;
      e.preventDefault();
      setOver(true);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
    },
    onDrop: (e: React.DragEvent) => {
      setOver(false);
      const file = e.dataTransfer.files[0];
      if (!file) return;
      e.preventDefault();
      setAdding({ file });
    },
  };
  const dropRing = over ? "outline-2 outline-dashed outline-[var(--dl-primary)]" : "";

  return (
    <ViewRoot>
      <SceneBanner
        title="Reading & learning"
        line={`${readCount} ${readCount === 1 ? "book" : "books"} this year, one chapter at a time.`}
        motif={LibraryMotif}
        control={
          <>
            <span className="dl-scene-glass px-4 text-[13px] font-semibold tabular-nums">
              {goals.books === null ? `${readCount} read in ${year}` : `${readCount} of ${goals.books} read`}
            </span>
            {demo && (
              <span className="dl-scene-glass px-4 text-[13px] font-semibold">
                <Flame className="h-4 w-4" />
                {state.spanishStreak}-day Spanish streak
              </span>
            )}
          </>
        }
      />

      {/* Reading now + goal */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        {bare ? (
          <div data-testid="no-books" className={`${CARD} ${dropRing}`} {...dropZone}>
            <CardHead icon={BookOpen} tone="blue" title="Reading now" sub="Nothing on the shelf yet" />
            <EmptyLine
              className="my-auto"
              action={{
                label: "Add book",
                onClick: () => {
                  askedWhenBare.current = true;
                  setAdding({});
                },
              }}
            >
              Add your first book.
            </EmptyLine>
          </div>
        ) : (
          <div className={CARD}>
            <CardHead
              icon={BookOpen}
              tone="blue"
              title="Reading now"
              sub={
                reading
                  ? // The chapter is the demo's guess: a book's chapters are not recorded
                    `${demo ? `Chapter ${chapter} · ` : ""}${pagesLeft} pages left`
                  : "Nothing on the go. Start one from the pile."
              }
              right={
                book.id && (
                  <button
                    type="button"
                    aria-label={`Delete ${book.title}`}
                    title="Delete"
                    onClick={() => setDeleteId(book.id)}
                    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[var(--dl-ink-3)] transition-colors hover:text-[var(--dl-coral)]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )
              }
            />
            {!book.id ? (
              <div className="my-auto flex flex-col items-center gap-3 py-8 text-center">
                <p className="dl-display text-[24px] leading-tight">No book yet</p>
                <p className="text-[13px] text-[var(--dl-ink-2)]">Add one of your own to start reading.</p>
                <button type="button" onClick={() => setAdding({})} className="dl-btn dl-btn-primary">
                  <Plus className="h-4 w-4" />
                  Add book
                </button>
              </div>
            ) : (
            <div className="my-auto grid grid-cols-[minmax(0,130px)_minmax(0,1fr)] items-center gap-5 sm:grid-cols-[minmax(0,170px)_minmax(0,1fr)] sm:gap-7">
              <motion.button
                key={book.id}
                type="button"
                aria-label={`Open ${book.title}`}
                onClick={() => setOpenId(book.id)}
                className="relative block w-full cursor-pointer text-left"
                style={{ perspective: 900 }}
                initial={{ opacity: 0, rotate: -12, x: -30 }}
                animate={{ opacity: 1, rotate: -4, x: 0 }}
                whileHover="open"
                transition={{ type: "spring", stiffness: 200, damping: 18 }}
              >
                <motion.div
                  className="relative"
                  style={{ transformStyle: "preserve-3d", filter: "drop-shadow(14px 22px 22px rgba(14,21,48,0.28))" }}
                  initial={{ rotateY: -14 }}
                  variants={{ open: { rotateY: -26, y: -6 } }}
                  animate={{ rotateY: -14, y: 0 }}
                  transition={{ type: "spring", stiffness: 220, damping: 18 }}
                >
                  <span
                    className="absolute top-[2%] right-[-7px] bottom-[2%] w-[8px] rounded-r-[3px]"
                    style={{ background: "repeating-linear-gradient(90deg, #fff 0px, #fff 1px, #e8ebf4 1px, #e8ebf4 2px)" }}
                  />
                  <BookCover book={book} />
                  <span
                    className="absolute w-[12px] transition-[left] duration-300"
                    style={{
                      height: 52,
                      top: "calc(100% - 14px)",
                      left: `${(6 + progress * 0.825).toFixed(2)}%`,
                      background: "linear-gradient(#c93a5a, #ff8fa6 30%, #e5486a)",
                      clipPath: "polygon(0 0, 100% 0, 100% 100%, 50% 84%, 0 100%)",
                      transform: "translateZ(-1px)",
                    }}
                  />
                </motion.div>
              </motion.button>
              <div className="min-w-0">
                <h2 className="dl-display text-[28px] leading-[1.05] sm:text-[34px]">{book.title}</h2>
                <p className="mt-1 text-[13.5px] text-[var(--dl-ink-2)]">{book.author}</p>
                <div className="mt-4 flex items-end justify-between">
                  <p className="text-[13px] text-[var(--dl-ink-2)]">
                    Page{" "}
                    <span className="font-semibold text-[var(--dl-ink)] tabular-nums">
                      <CountUp value={book.currentPage} />
                    </span>{" "}
                    of {book.pages}
                  </p>
                  <p className="dl-display text-[30px] leading-none">
                    <CountUp value={progress} />%
                  </p>
                </div>
                <div className="relative mt-2 h-3 overflow-hidden rounded-full bg-[var(--dl-surface-2)]">
                  <div
                    className="h-full rounded-full transition-[width] duration-300"
                    style={{ background: toneGradient("blue"), width: `${progress}%` }}
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={book.pages}
                  value={book.currentPage}
                  aria-label="Current page"
                  disabled={!reading}
                  onChange={(e) => {
                    const page = Number(e.target.value);
                    change((s) => turnTo(s, book.id, page));
                  }}
                  className="dl-range mt-3 w-full"
                  style={{ accentColor: "var(--dl-tone-blue)" }}
                />
                {/* The date rests on the pages-a-day goal */}
                {(pace !== null || pagesLeft <= 0) && (
                  <p className="mt-2 flex items-center gap-1.5 text-[12.5px] text-[var(--dl-ink-3)]">
                    <CalendarDays className="h-3.5 w-3.5 shrink-0" />
                    {pagesLeft > 0
                      ? `Done by ${weekday(doneBy)} ${shortDay(doneBy)} at ${pace} pages a day`
                      : "Last page turned. Mark it finished."}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!reading || pagesLeft <= 0}
                    onClick={logTen}
                    className="dl-btn dl-btn-primary"
                  >
                    +10 pages
                  </button>
                  <button
                    type="button"
                    disabled={!reading}
                    onClick={finish}
                    className="dl-btn dl-btn-ghost"
                  >
                    <Check className="h-4 w-4" />I finished it
                  </button>
                  <BookFile key={book.id} book={book} onRead={() => read(book.id)} />
                </div>
              </div>
            </div>
            )}
          </div>
        )}

        <ReadingGoal
          goals={goals}
          readCount={readCount}
          year={year}
          daysLeft={daysLeft}
          history={history}
          bare={bare}
        />
      </div>

      <LanguageCard />

      {!bare && (
        <>
          {/* Shelf */}
          <div
            data-testid="shelf"
            className={`dl-card flex h-full min-w-0 flex-col overflow-hidden ${dropRing}`}
            {...dropZone}
          >
            <div className="flex flex-col gap-3 p-5 pb-0 sm:p-6 sm:pb-0 md:flex-row md:items-start">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <CardHead
                  className="min-w-0 flex-1 md:mb-5"
                  icon={BookMarked}
                  tone="violet"
                  title="Your shelf"
                  sub={
                    <>
                      {state.books.length} {state.books.length === 1 ? "book" : "books"} ·{" "}
                      <span className="pointer-coarse:hidden">hover to pull one out, tap to open it</span>
                      <span className="hidden pointer-coarse:inline">tap to open</span>
                    </>
                  }
                />
                <button ref={shelfAdd} type="button" onClick={() => setAdding({})} className="dl-btn dl-btn-primary dl-btn-sm shrink-0">
                  <Plus className="h-3.5 w-3.5" />
                  Add book
                </button>
              </div>
              <div className="flex shrink-0 flex-wrap gap-1 self-start rounded-full bg-[var(--dl-surface-2)] p-1">
                {SHELF_FILTERS.map((f) => {
                  const on = filter === f;
                  return (
                    <button
                      key={f}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setFilter(f)}
                      className="h-7 cursor-pointer rounded-full px-3 text-[12px] font-semibold capitalize transition-colors"
                      style={{
                        background: on ? "var(--dl-surface)" : "none",
                        color: on ? "var(--dl-ink)" : "var(--dl-ink-3)",
                        boxShadow: on ? "0 1px 3px rgba(14,21,48,0.12)" : undefined,
                      }}
                    >
                      {f} {count(f)}
                    </button>
                  );
                })}
              </div>
            </div>
            <div
              className="relative mt-2"
              style={{ background: "linear-gradient(180deg, var(--dl-surface) 0%, var(--dl-soft-ink) 100%)" }}
            >
              <div className="overflow-x-auto pt-10">
                <div className="w-max min-w-full">
                  <div className="flex min-h-[220px] items-end gap-[3px] px-5 sm:px-6">
                    <svg width="64" height="150" viewBox="0 0 64 150" className="dl-float shrink-0 self-end" aria-hidden="true">
                      <path d="M32 96 C 30 70, 12 60, 8 40 C 22 46, 30 62, 32 96" fill="#5d9a64" />
                      <path d="M32 96 C 34 64, 50 54, 56 30 C 42 40, 34 60, 32 96" fill="#4e8a5a" />
                      <path d="M32 96 C 32 72, 28 50, 32 22 C 38 50, 36 72, 32 96" fill="#7fb07d" />
                      <path d="M14 96 h36 l-5 50 h-26 z" fill="#ff8a65" />
                      <path d="M12 96 h40 v8 h-40 z" fill="#e5486a" />
                    </svg>
                    <div className="w-3" />
                    <AnimatePresence initial={false} mode="popLayout">
                      {shelf.map((b) => (
                        <Spine key={b.id} book={b} onOpen={() => setOpenId(b.id)} />
                      ))}
                    </AnimatePresence>
                    <div className="w-3" />
                    <svg width="50" height="120" viewBox="0 0 50 120" className="shrink-0 self-end" aria-hidden="true">
                      <path d="M6 120 V 40 a 20 20 0 0 1 40 0 V 120 z" fill="#0e1530" />
                      <circle cx="26" cy="44" r="8" fill="#ffc53d" />
                      <path d="M6 108 h40" stroke="#3a4370" strokeWidth="3" />
                    </svg>
                  </div>
                  <div className="relative h-[18px]" style={{ background: "linear-gradient(#3a4370 0%, #1c2547 100%)" }}>
                    <div className="absolute inset-x-0 top-0 h-[3px] bg-white/20" />
                  </div>
                  <div className="h-[16px]" style={{ background: "linear-gradient(rgba(14,21,48,0.16), transparent)" }} />
                </div>
              </div>
            </div>
          </div>

          {/* Next up + last 12 weeks */}
          <div className={`grid grid-cols-[minmax(0,1fr)] gap-5 ${demo || history.any ? "md:grid-cols-2" : ""}`}>
            <div className={CARD}>
              <CardHead
                icon={Layers}
                tone="violet"
                title="Next up"
                sub={pile.length ? `${pile.length} ${pile.length === 1 ? "book" : "books"} in the pile · drag to reorder` : "The pile is empty"}
              />
              <Reorder.Group
                as="ul"
                axis="y"
                values={state.bookQueueIds}
                onReorder={(ids: string[]) => {
                  // A drag always swaps two neighbours, so the first change marks the pair
                  const at = ids.findIndex((id, i) => id !== state.bookQueueIds[i]);
                  if (at >= 0) reorderBookQueue(at, at + 1);
                }}
                className="-mx-2 divide-y divide-[var(--dl-line)]"
                style={{ overflowAnchor: "none" }}
              >
                {queue.map((b, i) => (
                  <QueuedBook
                    key={b.id}
                    book={b}
                    place={i + 1}
                    onStart={() => startQueuedBook(b.id)}
                    onDelete={() => setDeleteId(b.id)}
                    onStep={(step) => {
                      if (i + step >= 0 && i + step < queue.length) reorderBookQueue(i, i + step);
                    }}
                  />
                ))}
              </Reorder.Group>
              {setAside.length > 0 && (
                <ul className="-mx-2 divide-y divide-[var(--dl-line)] border-t border-[var(--dl-line)]">
                  {setAside.map((b, i) => (
                    <li
                      key={b.id}
                      className="group flex min-h-[64px] items-center gap-2 py-2 sm:gap-3 rounded-xl px-2 transition-colors hover:bg-[var(--dl-surface-2)]"
                    >
                      <span className="w-4 shrink-0 text-center text-[12px] font-semibold text-[var(--dl-ink-3)] tabular-nums">
                        {queue.length + i + 1}
                      </span>
                      <PileBook book={b} onStart={() => startQueuedBook(b.id)} onDelete={() => setDeleteId(b.id)} />
                    </li>
                  ))}
                </ul>
              )}
              <div className={`mt-auto grid gap-2 pt-5 ${pace ? "grid-cols-2" : ""}`}>
                <StatTile tone="violet" label="Pages in the pile" value={<CountUp value={pilePages} />} />
                {pace !== null && (
                  <StatTile
                    tone="blue"
                    label="At your pace"
                    value={
                      <>
                        <CountUp value={Math.ceil(pilePages / pace)} /> days
                      </>
                    }
                  />
                )}
              </div>
            </div>

            {(demo || history.any) && <TwelveWeeks history={history} todayKey={todayKey} />}
          </div>
        </>
      )}

      <BookDetailDrawer
        book={openBook}
        onClose={() => setOpenId(null)}
        onRead={(id) => {
          setOpenId(null);
          read(id);
        }}
        onDelete={(id) => {
          setOpenId(null);
          setDeleteId(id);
        }}
      />
      {/* Their own boundaries: loading one must not blank the page behind it */}
      <Suspense fallback={null}>
        {adding && <AddBookDialog dropped={adding.file} onClose={() => setAdding(null)} />}
      </Suspense>
      {doomed && <DeleteBookDialog book={doomed} onClose={() => setDeleteId(null)} />}
      <Suspense fallback={null}>{readId && <Reader bookId={readId} onClose={() => setReadId(null)} />}</Suspense>
    </ViewRoot>
  );
}

const Spine = React.forwardRef<HTMLButtonElement, { book: BookItem; onOpen: () => void }>(function Spine(
  { book, onOpen },
  ref
) {
  const { width, height, tone: own } = bookLook(book.id);
  const look = { width, height, tone: coverTone(book, own) };
  const reading = book.status === "reading";
  // White lettering on the dark spines, ink on the bright ones
  const dark = look.tone === "blue" || look.tone === "ink" || look.tone === "violet";
  const pulled = { y: -16, rotate: -3 };
  return (
    <motion.button
      ref={ref}
      layout="position"
      type="button"
      title={`${book.title} · ${book.author}`}
      aria-label={`${book.title} by ${book.author}`}
      onClick={onOpen}
      initial={{ opacity: 0, y: 40 }}
      animate={{ opacity: book.status === "want" ? 0.78 : 1, ...(reading ? pulled : { y: 0, rotate: 0 }) }}
      exit={{ opacity: 0, y: 40 }}
      whileHover={{ ...pulled, y: reading ? -22 : -16, opacity: 1 }}
      whileFocus={{ ...pulled, opacity: 1 }}
      whileTap={{ scale: 0.97 }}
      transition={{ type: "spring", stiffness: 320, damping: 22 }}
      className="relative shrink-0 origin-bottom cursor-pointer overflow-hidden rounded-t-[6px] rounded-b-[3px] text-white"
      style={{
        width: look.width,
        height: look.height,
        background: toneGradient(look.tone),
        boxShadow: "inset -6px 0 10px -6px rgba(0,0,0,0.35), inset 4px 0 8px -6px rgba(255,255,255,0.5)",
      }}
    >
      <span className="absolute inset-x-[5px] top-[10px] h-[2px] rounded bg-white/55" />
      <span className="absolute inset-x-[5px] top-[15px] h-[1px] rounded bg-white/40" />
      <span className="absolute inset-x-[5px] bottom-[26px] h-[2px] rounded bg-white/45" />
      <span
        className="dl-display absolute inset-x-0 top-[24px] bottom-[34px] flex items-center justify-center overflow-hidden px-1 text-[15px] leading-none whitespace-nowrap"
        style={{
          writingMode: "vertical-rl",
          transform: "rotate(180deg)",
          color: dark ? "#fff" : "rgba(14,21,48,0.86)",
        }}
      >
        {book.title}
      </span>
      <span
        className="absolute inset-x-0 bottom-[8px] text-center text-[8.5px] font-bold tracking-wider"
        style={{ color: dark ? "rgba(255,255,255,0.8)" : "rgba(14,21,48,0.6)" }}
      >
        {book.initials}
      </span>
      {reading && (
        <span
          className="absolute -top-px right-[22%] h-[34px] w-[7px] rounded-b-[2px]"
          style={{ background: "#e5486a", clipPath: "polygon(0 0, 100% 0, 100% 100%, 50% 82%, 0 100%)" }}
        />
      )}
    </motion.button>
  );
});
