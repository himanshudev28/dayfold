"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { AnimatePresence, Reorder, motion, useDragControls } from "framer-motion";
import {
  BookMarked,
  BookOpen,
  CalendarDays,
  Check,
  Flame,
  GripVertical,
  Languages,
  Layers,
  Play,
  Plus,
  RotateCcw,
  Target,
  Trash2,
} from "lucide-react";
import { SPANISH_CARDS } from "@/lib/seed";
import { usePlanner } from "@/lib/store";
import { hasReadDay, newlyRead, readIn, readOn } from "@/lib/books/model";
import { demoDay } from "@/lib/day";
import { addDays, diffDays, fromKey, weekdayIndex } from "@/lib/dates";
import type { BookItem, ToneKey } from "@/lib/types";
import { triggerBurst } from "@/components/shared/ConfettiBurst";
import {
  BookCover,
  BookDetailDrawer,
  CARD,
  CardHead,
  CountUp,
  PageHead,
  StatTile,
  bookLook,
  toneGradient,
  ViewRoot,
} from "@/components/shared/Drawers";
import { BookFile } from "@/components/books/BookFile";
import { EmptyLine } from "@/components/shared/EmptyLine";
import { DeleteBookDialog } from "@/components/books/DeleteBookDialog";

// Nothing about PDFs is downloaded until one of these is opened
const AddBookDialog = dynamic(() => import("@/components/books/AddBookDialog"));
const Reader = dynamic(() => import("@/components/books/Reader"));

/** The date `offset` days from today. */
const dayAt = (todayKey: string, offset: number) => fromKey(addDays(todayKey, offset));
const shortDay = (d: Date) => `${d.getDate()} ${d.toLocaleDateString("en-GB", { month: "short" }).slice(0, 3)}`;
const weekday = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "short" });

const GOAL = 24;
// Everything from here to PAGES_84 is the demo's own: an account records no pages per day
/** Books the demo finished in 2026 that are no longer on its shelf. */
const READ_BEFORE = 14;
const PACE = 28;
const TICK_TONES: ToneKey[] = ["blue", "coral", "green", "violet", "sun", "sky"];
const PAGES_14 = [22, 35, 18, 0, 41, 30, 26, 12, 38, 44, 20, 0, 33, 14];
const PAGES_MAX = Math.max(...PAGES_14);

/** Demo reading log (the planner does not record pages per day): the 84 days up to today. */
const PAGES_84 = [
  38, 51, 24, 4, 0, 19, 0, 5, 38, 39, 22, 35, 48, 0, 0, 14, 21, 2, 8, 41, 44, 24, 0, 43, 19, 0, 10, 23, 8, 11, 44, 0,
  24, 25, 38, 17, 0, 8, 27, 15, 0, 45, 50, 23, 18, 32, 15, 0, 7, 0, 22, 18, 45, 51, 21, 11, 26, 15, 0, 8, 36, 29, 21,
  43, 49, 18, 5, 0, 16, 0, 10, 41, 36, 22, 39, 46, 0, 0, 17, 18, 0, 13, 45, 41,
];
const HEAT = ["var(--dl-track)", "#c9ecff", "#7cc8f5", "#3d9be6", "#2f45d6"];
const heatLevel = (pages: number) => (pages === 0 ? 0 : Math.min(4, 1 + Math.floor(pages / 12)));

const SHELF_FILTERS = ["all", "read", "reading", "want"] as const;
type ShelfFilter = (typeof SHELF_FILTERS)[number];

const WEEK = ["M", "T", "W", "T", "F", "S", "S"];
const WEEK_DONE = 4;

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
  const { state, owner, demo, updateBook, updateBookPage, finishCurrentBook, startQueuedBook, reorderBookQueue, todayKey } =
    usePlanner();
  const dayFrom = (offset: number) => dayAt(todayKey, offset);
  const year = todayKey.slice(0, 4);
  const daysLeft = diffDays(todayKey, `${year}-12-31`) + 1;
  const [filter, setFilter] = useState<ShelfFilter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [readId, setReadId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [adding, setAdding] = useState<{ file?: File } | null>(null);
  const [over, setOver] = useState(false);
  const [bar, setBar] = useState<number | null>(null);
  const [square, setSquare] = useState<number | null>(null);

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
  const doneBy = dayFrom(Math.ceil(pagesLeft / PACE));

  // The demo's shelf belongs to the year it was made in, whichever that is.
  // A signed-in planner that began as the demo counts only the books it holds.
  const demoYear = demo ? demoDay(state)?.slice(0, 4) : undefined;
  // Its finished books carry no day, which counts as 2026 unless the demo is newer
  const undated = year === "2026" ? 0 : state.books.filter((b) => b.status === "read" && !hasReadDay(b)).length;
  const readCount = readIn(state, year) + (demoYear === year ? READ_BEFORE + undated : 0);
  const toGo = Math.max(0, GOAL - readCount);
  /** Short of an even pace through the year. */
  const behind = Math.max(0, Math.round(GOAL * (1 - (daysLeft - 1) / 365)) - readCount);

  /* The drawer marks a book read without saying when: its day is noted here, for the goal */
  const seen = useRef({ owner, books: state.books });
  useEffect(() => {
    // Another person's planner is not a change to this one
    if (seen.current.owner === owner) {
      for (const b of newlyRead(seen.current.books, state.books)) updateBook(b.id, readOn(todayKey));
    }
    seen.current = { owner, books: state.books };
  }, [owner, state.books, todayKey, updateBook]);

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
      <PageHead
        eyebrow="Library"
        title="Reading & learning"
        intro={`${readCount} ${readCount === 1 ? "book" : "books"} this year, one chapter at a time.${
          demo ? " Pull a book off the shelf, log your pages, and keep the streak warm." : bare ? "" : " Pull a book off the shelf and log your pages."
        }`}
      >
        <div className="flex items-stretch divide-x divide-[var(--dl-line)] rounded-2xl border border-[var(--dl-line)] bg-[var(--dl-surface)] shadow-[var(--dl-shadow)]">
          <div className="px-4 py-2.5">
            <p className="dl-display text-[26px] leading-none">
              <CountUp value={readCount} />
              <span className="text-[15px] text-[var(--dl-ink-3)]">/{GOAL}</span>
            </p>
            <p className="mt-1 text-[11.5px] font-semibold text-[var(--dl-ink-3)]">Books read</p>
          </div>
          {demo && (
            <div className="px-4 py-2.5">
              <p className="dl-display flex items-center gap-1 text-[26px] leading-none">
                <Flame className="h-5 w-5 text-[var(--dl-coral)]" />
                <CountUp value={state.spanishStreak} />
              </p>
              <p className="mt-1 text-[11.5px] font-semibold text-[var(--dl-ink-3)]">Spanish streak</p>
            </div>
          )}
        </div>
      </PageHead>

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
                  onChange={(e) => updateBookPage(book.id, Number(e.target.value))}
                  className="dl-range mt-3 w-full"
                  style={{ accentColor: "var(--dl-tone-blue)" }}
                />
                {/* The date rests on the demo's pace */}
                {(demo || pagesLeft <= 0) && (
                  <p className="mt-2 flex items-center gap-1.5 text-[12.5px] text-[var(--dl-ink-3)]">
                    <CalendarDays className="h-3.5 w-3.5 shrink-0" />
                    {pagesLeft > 0
                      ? `Done by ${weekday(doneBy)} ${shortDay(doneBy)} at ${PACE} pages a day`
                      : "Last page turned. Mark it finished."}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!reading || pagesLeft <= 0}
                    onClick={(e) => {
                      updateBookPage(book.id, book.currentPage + 10);
                      triggerBurst(e, "+10 pages", 680);
                    }}
                    className="dl-btn dl-btn-primary"
                  >
                    +10 pages
                  </button>
                  <button
                    type="button"
                    disabled={!reading}
                    onClick={(e) => {
                      triggerBurst(e, "Finished!", 840);
                      finishCurrentBook();
                    }}
                    className="dl-btn dl-btn-ghost"
                  >
                    <Check className="h-4 w-4" />I finished it
                  </button>
                  <BookFile key={book.id} book={book} onRead={() => setReadId(book.id)} />
                </div>
              </div>
            </div>
            )}
          </div>
        )}

        <div className={CARD}>
          <CardHead icon={Target} tone="green" title="Reading goal" sub={`${GOAL} books in ${year}`} />
          <div className={`flex items-center gap-5 ${demo ? "" : "my-auto"}`}>
            <GoalRing count={readCount} />
            <div className="min-w-0">
              <p className="dl-display text-[22px] leading-tight">
                {behind ? `${behind} behind. Easy catch-up.` : toGo ? "Right on pace." : "Goal reached. Bravo!"}
              </p>
              <p className="mt-1 text-[13px] text-[var(--dl-ink-2)]">
                {toGo} to go · {daysLeft} {daysLeft === 1 ? "day" : "days"} left this year
              </p>
              <div className="mt-2 flex gap-[3px]" aria-hidden="true">
                {Array.from({ length: GOAL }).map((_, i) => (
                  <motion.span
                    key={i}
                    className="h-4 w-[5px] origin-bottom rounded-[2px]"
                    style={{
                      background: i < readCount ? `var(--dl-tone-${TICK_TONES[i % TICK_TONES.length]})` : "var(--dl-line)",
                    }}
                    initial={{ scaleY: 0 }}
                    animate={{ scaleY: 1 }}
                    transition={{ type: "spring", stiffness: 400, damping: 18, delay: 0.2 + i * 0.025 }}
                  />
                ))}
              </div>
            </div>
          </div>
          {demo && (
            <div className="mt-auto pt-6">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[11px] font-semibold tracking-[0.14em] text-[var(--dl-ink-3)] uppercase">
                  Pages a day · last 14 days
                </p>
                <span className="text-[12.5px] font-semibold text-[var(--dl-ink-2)] tabular-nums">
                  {bar === null ? (
                    <>
                      <CountUp value={PAGES_14.reduce((s, n) => s + n, 0)} /> pages
                    </>
                  ) : (
                    `${bar === 13 ? "Today" : `${weekday(dayFrom(bar - 13))} ${shortDay(dayFrom(bar - 13))}`} · ${PAGES_14[bar]}`
                  )}
                </span>
              </div>
              <div className="relative mt-4 flex h-[110px] items-end gap-[5px]" onMouseLeave={() => setBar(null)}>
                <div
                  className="pointer-events-none absolute inset-x-0 border-t border-dashed"
                  style={{ bottom: `${(PACE / PAGES_MAX) * 100}%`, borderColor: "var(--dl-line-2)" }}
                >
                  <span className="absolute -top-[18px] left-0 z-10 rounded bg-white/80 px-1 text-[10.5px] font-semibold text-[var(--dl-ink-3)]">
                    avg {PACE}
                  </span>
                </div>
                {PAGES_14.map((n, i) => (
                  <div
                    key={i}
                    className="relative flex h-full min-w-0 flex-1 items-end"
                    onMouseEnter={() => setBar(i)}
                    title={`${i === 13 ? "Today" : shortDay(dayFrom(i - 13))} · ${n} pages`}
                  >
                    <motion.div
                      className="w-full rounded-[6px] transition-opacity duration-200"
                      style={{
                        background: i === 13 ? "var(--dl-ai)" : "linear-gradient(#5ec8ff, #1d8fe1)",
                        opacity: bar === null || bar === i ? 1 : 0.4,
                      }}
                      initial={{ height: "0%" }}
                      whileInView={{ height: `${Math.max(3, (n / PAGES_MAX) * 100)}%` }}
                      viewport={{ once: true }}
                      transition={{ type: "spring", stiffness: 170, damping: 18, delay: i * 0.03 }}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {demo && <SpanishCard />}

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
          <div className={`grid grid-cols-[minmax(0,1fr)] gap-5 ${demo ? "md:grid-cols-2" : ""}`}>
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
              <div className={`mt-auto grid gap-2 pt-5 ${demo ? "grid-cols-2" : ""}`}>
                <StatTile tone="violet" label="Pages in the pile" value={<CountUp value={pilePages} />} />
                {demo && (
                  <StatTile
                    tone="blue"
                    label="At your pace"
                    value={
                      <>
                        <CountUp value={Math.ceil(pilePages / PACE)} /> days
                      </>
                    }
                  />
                )}
              </div>
            </div>

            {demo && (
              <div className={CARD}>
                <CardHead
                  icon={CalendarDays}
                  tone="sky"
                  title="Last 12 weeks"
                  sub="One square a day, darker means more pages"
                  right={
                    <span className="dl-chip dl-chip-sky">
                      <Flame className="h-3 w-3" />
                      3-day run
                    </span>
                  }
                />
                <div className="grid grid-flow-col grid-rows-7 gap-[4px]" onMouseLeave={() => setSquare(null)}>
                  {PAGES_84.map((n, i) => (
                    <motion.span
                      key={i}
                      title={`${shortDay(dayFrom(i - 83))} · ${n} pages`}
                      onMouseEnter={() => setSquare(i)}
                      className="aspect-square rounded-[4px]"
                      style={{
                        background: HEAT[heatLevel(n)],
                        outline: i === 83 ? "2px solid var(--dl-primary)" : undefined,
                        outlineOffset: 1,
                      }}
                      initial={{ opacity: 0, scale: 0.4 }}
                      whileInView={{ opacity: 1, scale: 1 }}
                      viewport={{ once: true }}
                      whileHover={{ scale: 1.25 }}
                      transition={{ type: "spring", stiffness: 380, damping: 22, delay: square === null ? Math.floor(i / 7) * 0.03 : 0 }}
                    />
                  ))}
                </div>
                <div className="mt-3 flex items-center justify-between text-[11.5px] text-[var(--dl-ink-3)]">
                  <span className="min-h-[16px] font-medium text-[var(--dl-ink-2)]">
                    {square === null
                      ? "Hover a day"
                      : `${weekday(dayFrom(square - 83))} ${shortDay(dayFrom(square - 83))} · ${PAGES_84[square] || "no"} pages`}
                  </span>
                  <span className="flex items-center gap-1">
                    Less
                    {HEAT.map((c) => (
                      <span key={c} className="h-[10px] w-[10px] rounded-[3px]" style={{ background: c }} />
                    ))}
                    More
                  </span>
                </div>
                <div className="mt-auto grid grid-cols-3 gap-2 pt-5">
                  <StatTile tone="sky" label="Best day" value={<CountUp value={Math.max(...PAGES_84)} />} sub="pages" />
                  <StatTile tone="blue" label="Days read" value={<CountUp value={PAGES_84.filter(Boolean).length} />} sub="of 84" />
                  <StatTile
                    tone="violet"
                    label="Average"
                    value={<CountUp value={Math.round(PAGES_84.reduce((s, n) => s + n, 0) / 84)} />}
                    sub="pages a day"
                  />
                </div>
              </div>
            )}
          </div>
        </>
      )}

      <BookDetailDrawer
        book={openBook}
        onClose={() => setOpenId(null)}
        onRead={(id) => {
          setOpenId(null);
          setReadId(id);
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

function GoalRing({ count }: { count: number }) {
  const r = 46;
  const length = 2 * Math.PI * r;
  return (
    <div className="group relative shrink-0">
      <svg
        width="116"
        height="116"
        viewBox="0 0 116 116"
        className="-rotate-90 transition-transform duration-500 group-hover:rotate-[-80deg]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="dl-lib-ring" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#2fd39a" />
            <stop offset="100%" stopColor="#1d8fe1" />
          </linearGradient>
        </defs>
        <circle cx="58" cy="58" r={r} fill="none" stroke="var(--dl-mint-soft)" strokeWidth="11" />
        <motion.circle
          cx="58"
          cy="58"
          r={r}
          fill="none"
          stroke="url(#dl-lib-ring)"
          strokeWidth="11"
          strokeLinecap="round"
          strokeDasharray={length}
          initial={{ strokeDashoffset: length }}
          animate={{ strokeDashoffset: length * (1 - Math.min(1, count / GOAL)) }}
          transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <p className="dl-display text-[34px] leading-none">
          <CountUp value={count} />
        </p>
        <p className="text-[11px] font-semibold text-[var(--dl-ink-3)]">of {GOAL} books</p>
      </div>
    </div>
  );
}

function SpanishCard() {
  const { state, answerFlashcard, todayKey } = usePlanner();
  const todayIdx = weekdayIndex(todayKey);
  const [flipped, setFlipped] = useState(false);
  const [practised, setPractised] = useState(false);
  const card = SPANISH_CARDS[state.flashcardIndex];

  const answer = (e: React.MouseEvent, gotIt: boolean) => {
    if (gotIt) {
      triggerBurst(e, "¡Muy bien!", 780);
      setPractised(true);
    }
    setFlipped(false);
    answerFlashcard(gotIt);
  };

  return (
    <div className={CARD}>
      <CardHead
        icon={Languages}
        tone="coral"
        title="Spanish"
        sub={`Card ${state.flashcardIndex + 1} of ${SPANISH_CARDS.length} · ${state.spanishXp} xp`}
        right={
          <span className="dl-chip dl-chip-coral">
            <motion.span
              className="inline-flex"
              animate={{ scale: [1, 1.18, 1] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
            >
              <Flame className="h-3 w-3" />
            </motion.span>
            {state.spanishStreak}d
          </span>
        }
      />
      <div className="grid gap-5 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] md:items-center">
        <div className="relative h-[150px]" style={{ perspective: 1000 }}>
          <AnimatePresence initial={false}>
            {/* Keyed by card, so a new one slides in with its answer still hidden */}
            <motion.div
              key={card.id}
              className="absolute inset-0"
              initial={{ opacity: 0, x: 60, rotate: 3 }}
              animate={{ opacity: 1, x: 0, rotate: 0 }}
              exit={{ opacity: 0, x: -60, rotate: -3 }}
              transition={{ type: "spring", stiffness: 260, damping: 26 }}
            >
              <motion.button
                type="button"
                aria-label={flipped ? `In English: ${card.prompt} Flip back` : `${card.answer} Show the answer`}
                onClick={() => setFlipped((f) => !f)}
                className="relative h-full w-full cursor-pointer text-left"
                style={{ transformStyle: "preserve-3d" }}
                animate={{ rotateY: flipped ? 180 : 0 }}
                transition={{ type: "spring", stiffness: 180, damping: 20 }}
              >
                <div
                  className="absolute inset-0 flex flex-col justify-between overflow-hidden rounded-[20px] p-4 text-white"
                  style={{ background: toneGradient("coral"), backfaceVisibility: "hidden" }}
                >
                  <span className="pointer-events-none absolute -top-8 -right-8 h-24 w-24 rounded-full bg-white/15" />
                  <span className="text-[11px] font-bold tracking-[0.16em] text-white/80 uppercase">Spanish</span>
                  <p lang="es" className="dl-display text-[22px] leading-[1.1]">
                    “{card.answer}”
                  </p>
                  <span className="text-[11.5px] text-white/80">Tap to flip · hint: {card.hint}</span>
                </div>
                <div
                  className="absolute inset-0 flex flex-col justify-between overflow-hidden rounded-[20px] p-4 text-white"
                  style={{
                    background: toneGradient("violet"),
                    backfaceVisibility: "hidden",
                    transform: "rotateY(180deg)",
                  }}
                >
                  <span className="pointer-events-none absolute -bottom-8 -left-8 h-24 w-24 rounded-full bg-white/15" />
                  <span className="text-[11px] font-bold tracking-[0.16em] text-white/80 uppercase">Answer</span>
                  <p className="dl-display text-[22px] leading-[1.1]">{card.prompt}</p>
                  <span className="text-[11.5px] text-white/80">Did you get it?</span>
                </div>
              </motion.button>
            </motion.div>
          </AnimatePresence>
        </div>
        <div className="flex flex-col gap-5">
          <div className="flex gap-2">
            <button type="button" onClick={(e) => answer(e, false)} className="dl-btn dl-btn-ghost flex-1">
              <RotateCcw className="h-3.5 w-3.5" />
              Again
            </button>
            <button
              type="button"
              onClick={(e) => answer(e, true)}
              className="dl-btn dl-btn-primary flex-1"
              style={{ background: "var(--dl-coral)", color: "var(--dl-on-tone)" }}
            >
              <Check className="h-3.5 w-3.5" />
              Got it
            </button>
          </div>
          <div>
            <p className="mb-2 text-[11px] font-semibold tracking-[0.14em] text-[var(--dl-ink-3)] uppercase">This week</p>
            <div className="flex items-center justify-between">
              {WEEK.map((d, i) => {
                const done = i < Math.min(WEEK_DONE, todayIdx) || (i === todayIdx && practised);
                return (
                  <motion.span
                    key={i}
                    className="flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold"
                    initial={false}
                    animate={{ scale: done ? 1 : 0.85 }}
                    transition={{ type: "spring", stiffness: 420, damping: 12 }}
                    style={{
                      background: done ? toneGradient("coral") : "var(--dl-surface-2)",
                      color: done ? "#fff" : "var(--dl-ink-3)",
                      outline: i === todayIdx ? "2px solid var(--dl-coral)" : undefined,
                      outlineOffset: 2,
                    }}
                  >
                    {done ? <Flame className="h-3.5 w-3.5" /> : d}
                  </motion.span>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const Spine = React.forwardRef<HTMLButtonElement, { book: BookItem; onOpen: () => void }>(function Spine(
  { book, onOpen },
  ref
) {
  const look = bookLook(book.id);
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
