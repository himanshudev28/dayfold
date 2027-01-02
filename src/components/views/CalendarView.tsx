"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useIsPresent } from "framer-motion";
import {
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Plus,
  SquareCheck,
  X,
} from "lucide-react";
import { eventMinutes, formatClock } from "@/lib/schedule";
import { newId, usePlanner } from "@/lib/store";
import { useNow } from "@/lib/useNow";
import { dueIn, paidUpTo, tapMonth } from "@/lib/bills";
import { formatMoney } from "@/lib/money";
import { CalendarEvent, PlannerState, ToneKey } from "@/lib/types";
import { CATEGORY_TONE } from "@/lib/items";
import { prefsOf } from "@/lib/planner-docs";
import { gridMonth, gridWeek } from "@/lib/calendar/grid";
import * as ev from "@/lib/calendar/events";
import { onDayRequested, takeRequestedDay } from "@/lib/calendar/pendingDay";
import { dayBlocks } from "@/lib/plan/link";
import type { ImportedEvent } from "@/lib/ics";
import { SceneBanner } from "@/components/scene/SceneBanner";
import { CalendarMotif } from "@/components/scene/motifs/calendar";
import { DayDrawer, type DayActions, type NewEntry } from "@/components/calendar/DayDrawer";
import { ComingList, ComingUpCard, ReviewCard, Sheet, UndatedCard, UndatedList } from "@/components/calendar/SummaryCards";
import { ImportDrawer } from "@/components/calendar/ImportDrawer";
import { useWeekDrag, type WeekDrag } from "@/components/calendar/useWeekDrag";
import {
  CATEGORIES,
  describeDate,
  timeChoices,
  type CalItem,
  type Category,
  type DayItem,
} from "@/components/calendar/shared";
import { eventLength } from "@/lib/items";
import { useDialog } from "@/components/shell/useDialog";
import { WeeklyReviewModal } from "@/components/shell/WeeklyReviewModal";
import { announce } from "@/components/shared/announce";
import { canDeleteEvent, mirrorsBill, mirrorsBirthday } from "@/lib/remove";
import { birthdayIn } from "@/lib/day";
import { triggerBurst } from "@/components/shared/ConfettiBurst";
import {
  addDays,
  daysInMonth,
  diffDays,
  formatDayMonth,
  formatMonth,
  formatWeekday,
  monthKey,
} from "@/lib/dates";
import { useFollowToday } from "./useFollowToday";

const MAX_PILLS = 3;
// Calendar events carry a start time but no length, so count each timed one as an hour

// Week view hour grid, which grows for a week with something earlier or later
const WEEK_FIRST_HOUR = 7;
const WEEK_LAST_HOUR = 23;
const HOUR_PX = 46;

/** Solid fills for week blocks, the same in both themes so the white text stays readable. */
const FILL: Record<ToneKey, string> = {
  blue: "linear-gradient(135deg, #4d68f2, #2f47d4)",
  violet: "linear-gradient(135deg, #8f70ff, #6a47e6)",
  coral: "linear-gradient(135deg, #e9587a, #cc3358)",
  green: "linear-gradient(135deg, #12a673, #087a54)",
  sky: "linear-gradient(135deg, #2796e8, #0f6fbd)",
  sun: "linear-gradient(135deg, #b97a00, #965f00)",
  pink: "linear-gradient(135deg, #e363a6, #c23b84)",
  ink: "linear-gradient(135deg, #3a4370, #1f2750)",
};
const barFill = (tone: ToneKey) =>
  `linear-gradient(180deg, color-mix(in srgb, var(--dl-tone-${tone}) 65%, white), var(--dl-tone-${tone}))`;

const pad = (n: number) => String(n).padStart(2, "0");

const shiftMonth = (key: string, by: number) => {
  const first = `${monthKey(key)}-01`;
  return `${monthKey(addDays(first, by > 0 ? daysInMonth(first) : -1))}-01`;
};
/** The first day of the month this many months after the one holding `key`. */
const monthsOn = (key: string, count: number) => Array.from({ length: count }).reduce<string>((k) => shiftMonth(k, 1), `${monthKey(key)}-01`);

const TASK_TONE: Record<string, ToneKey> = {
  Work: "blue",
  Money: "green",
  Health: "coral",
  Life: "pink",
  Home: "sun",
};
const taskCategory = (c: string): Category =>
  CATEGORIES.some((x) => x.key === c) ? (c as Category) : "Me";

const clockMin = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

function eventMeta(ev: CalendarEvent) {
  const when = ev.time ?? "All day";
  if (ev.kind === "bill") return `${when} · Bill · Money`;
  if (ev.kind === "birthday") return `${when} · Birthday · Family`;
  if (ev.kind === "trip") return `${when} · Trip`;
  if (ev.kind === "task") return `${when} · Task`;
  const until = ev.time && ev.durationMin ? ` · until ${formatClock(clockMin(ev.time) + ev.durationMin)}` : "";
  return `${when} · ${ev.weekly ? "Every week" : "Your event"}${until}`;
}

export function buildItems(
  state: PlannerState,
  todayKey: string,
  months: string[]
) {
  const { calendarEvents, tasks, laterTasks, bills, birthdays, days } = state;
  const byDate = new Map<string, CalItem[]>();
  const push = (date: string, item: CalItem) => {
    const list = byDate.get(date);
    if (list) list.push(item);
    else byDate.set(date, [item]);
  };

  for (const t of [...tasks, ...laterTasks]) {
    const later = t.date !== undefined && t.date > todayKey;
    push(later ? t.date! : todayKey, {
      key: `task-${t.id}`,
      id: t.id,
      source: "task",
      title: t.title,
      category: taskCategory(t.category),
      tone: TASK_TONE[t.category] ?? "violet",
      durationMin: 0,
      tickable: true,
      done: t.done,
      meta: "",
      link: later ? "Scheduled task" : t.starred ? "Today's top three" : "Today's list",
    });
  }
  for (const ev of calendarEvents) {
    const [h, m] = ev.time ? ev.time.split(":").map(Number) : [];
    const bill = ev.billId ? bills.find((b) => b.id === ev.billId) : undefined;
    const month = monthKey(ev.date);
    const paid = bill !== undefined && month <= paidUpTo(bill, todayKey);
    const past = Boolean(ev.billId) && month < monthKey(todayKey);
    push(ev.date, {
      key: `event-${ev.id}`,
      id: ev.id,
      source: "event",
      title: ev.title,
      category: ev.category,
      tone: ev.tone,
      startMin: ev.time ? h * 60 + m : undefined,
      durationMin: ev.time ? eventMinutes(ev, h * 60 + m) : 0,
      // Only where a tick is for this entry's own month
      tickable: ev.billId
        ? bill !== undefined && tapMonth(bill, todayKey) === month
        : ev.kind === "bill" || ev.kind === "task",
      done: ev.billId ? paid : Boolean(ev.done),
      meta: past ? `All day · Bill · ${paid ? "Paid" : "Not paid"}` : eventMeta(ev),
      billId: ev.billId,
    });
  }
  // A planned block takes its title and tick from its task, and goes when the task does
  for (const b of dayBlocks(state)) {
    push(todayKey, {
      key: `block-${b.id}`,
      id: b.id,
      source: "block",
      title: b.title,
      category: b.category,
      tone: b.tone,
      startMin: b.startMin,
      durationMin: b.durationMin,
      tickable: false,
      done: Boolean(b.done),
      meta: "",
      location: b.location,
      link: "Today's plan",
    });
  }
  // Past days: what was finished and what was on the plan
  for (const record of Object.values(days)) {
    if (record.date >= todayKey) continue;
    for (const t of record.tasks) {
      push(record.date, {
        key: `record-${record.date}-${t.id}`,
        id: t.id,
        source: "record",
        title: t.title,
        category: taskCategory(t.category),
        tone: TASK_TONE[t.category] ?? "violet",
        durationMin: 0,
        tickable: false,
        done: true,
        meta: "All day · Finished",
      });
    }
    for (const b of dayBlocks(state, record.date)) {
      push(record.date, {
        key: `record-${record.date}-${b.id}`,
        id: b.id,
        source: "record",
        title: b.title,
        category: b.category,
        tone: b.tone,
        startMin: b.startMin,
        durationMin: b.durationMin,
        tickable: false,
        done: Boolean(b.done),
        meta: "",
        location: b.location,
      });
    }
  }
  // Bills and birthdays repeat: mark the months that have no event of their own
  for (const month of months) {
    if (month < monthKey(todayKey)) continue;
    for (const bill of bills) {
      const hasEvent = calendarEvents.some(
        (e) => monthKey(e.date) === month && mirrorsBill(e, bill)
      );
      const date = dueIn(bill, month);
      // Nothing was due before the bill was added
      if (hasEvent || date < (bill.since ?? "")) continue;
      const tickable = tapMonth(bill, todayKey) === month;
      push(date, {
        key: `bill-${bill.id}-${month}`,
        id: bill.id,
        source: "marker",
        title: `${bill.name} · ${formatMoney(bill.amount)}`,
        category: "Money",
        tone: "sun",
        durationMin: 0,
        tickable,
        done: month <= paidUpTo(bill, todayKey),
        meta: "All day · Bill · Money",
        billId: tickable ? bill.id : undefined,
      });
    }
    for (const person of birthdays) {
      const next = addDays(todayKey, person.daysLeft);
      const date = birthdayIn(person, Number(month.slice(0, 4)), next);
      if (monthKey(date) !== month || date < next) continue;
      if (calendarEvents.some((e) => e.date === date && mirrorsBirthday(e, person))) {
        continue;
      }
      const turns = person.turns + Number(date.slice(0, 4)) - Number(next.slice(0, 4));
      push(date, {
        key: `birthday-${person.id}-${month}`,
        id: person.id,
        source: "marker",
        title: person.ageUnknown ? `${person.name}'s birthday` : `${person.name}'s birthday · ${turns}`,
        category: "Family",
        tone: "pink",
        durationMin: 0,
        tickable: false,
        done: false,
        meta: "All day · Birthday · Family",
      });
    }
  }
  // All-day first, then by start time (sort is stable, so insertion order breaks ties)
  for (const list of byDate.values()) list.sort((a, z) => (a.startMin ?? -1) - (z.startMin ?? -1));
  return byDate;
}

/** The hours a week has to show so that every timed item is on the grid. */
function weekHours(items: CalItem[]) {
  const timed = items.flatMap((i) => (i.startMin === undefined ? [] : { start: i.startMin, end: i.startMin + i.durationMin }));
  return {
    firstHour: Math.min(WEEK_FIRST_HOUR, ...timed.map((t) => Math.floor(t.start / 60))),
    lastHour: Math.min(24, Math.max(WEEK_LAST_HOUR, ...timed.map((t) => Math.ceil(t.end / 60)))),
  };
}

/** Side-by-side lanes for overlapping timed items (input is already sorted by start). */
function layoutLanes(items: CalItem[]) {
  const placed: { item: CalItem; start: number; lane: number; lanes: number }[] = [];
  let cluster: typeof placed = [];
  let laneEnds: number[] = [];
  const close = () => {
    for (const p of cluster) p.lanes = laneEnds.length;
    cluster = [];
    laneEnds = [];
  };
  for (const item of items) {
    if (item.startMin === undefined) continue;
    const start = item.startMin;
    if (laneEnds.every((end) => end <= start)) close();
    const free = laneEnds.findIndex((end) => end <= start);
    const lane = free === -1 ? laneEnds.length : free;
    laneEnds[lane] = start + item.durationMin;
    const entry = { item, start, lane, lanes: 1 };
    cluster.push(entry);
    placed.push(entry);
  }
  close();
  return placed;
}

const ARROW_DAYS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

/**
 * Lets the keys move an event: arrows go a day sideways and a week up or down.
 * On the hour grid up and down are a quarter hour, and Page Up and Down a week.
 * Enter opens its day.
 */
function moveKeys(
  item: CalItem,
  onStep: (item: CalItem, days: number) => void,
  onOpen: (item: CalItem) => void,
  onNudge?: (item: CalItem, minutes: number) => void
) {
  const time = item.startMin !== undefined ? `${formatClock(item.startMin)} ` : "";
  return {
    role: "button",
    tabIndex: 0,
    "aria-label": `${time}${item.title}. ${
      onNudge
        ? "Left and right move it a day, up and down 15 minutes, Page Up and Page Down a week"
        : "Arrow keys move it to another day"
    }, Enter opens its day`,
    onKeyDown: (e: React.KeyboardEvent) => {
      const minutes = onNudge && (e.key === "ArrowUp" ? -15 : e.key === "ArrowDown" ? 15 : 0);
      const days = onNudge ? { ArrowLeft: -1, ArrowRight: 1, PageUp: -7, PageDown: 7 }[e.key] : ARROW_DAYS[e.key];
      if (!minutes && !days && e.key !== "Enter") return;
      e.preventDefault();
      e.stopPropagation();
      if (minutes) onNudge?.(item, minutes);
      else if (days) onStep(item, days);
      else onOpen(item);
    },
  };
}

/** Only real calendar events can move; today's tasks and blocks belong to the Today page. */
function ItemPill({
  item,
  dragging,
  onDragStart,
  onDragEnd,
  onStep,
  onTick,
  onOpen,
}: {
  item: CalItem;
  dragging: boolean;
  onStep: (item: CalItem, days: number) => void;
  onDragStart: (item: CalItem) => void;
  onDragEnd: () => void;
  onOpen: (item: CalItem) => void;
  /** Given in the week's all-day row, which is tinted and has real checkboxes. */
  onTick?: (e: React.MouseEvent, item: CalItem) => void;
}) {
  const movable = item.source === "event";
  const label = `${item.startMin !== undefined ? `${formatClock(item.startMin)} ` : ""}${item.title}`;
  const drag = {
    title: label,
    draggable: movable,
    onDragStart: (e: React.DragEvent) => {
      e.stopPropagation();
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", item.title);
      onDragStart(item);
    },
    onDragEnd,
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation();
      onOpen(item);
    },
    onDoubleClick: (e: React.MouseEvent) => e.stopPropagation(),
  };
  const grab = movable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer";

  if (onTick) {
    return (
      <div
        {...drag}
        className={`flex h-[26px] w-full min-w-0 items-center gap-1.5 rounded-lg px-1.5 text-[12px] font-medium ${
          dragging ? "opacity-40" : ""
        }`}
        style={{ background: `var(--dl-soft-${item.tone})` }}
      >
        {item.tickable && (
          <button
            type="button"
            aria-pressed={item.done}
            aria-label={`${item.done ? "Mark not done" : "Mark done"}: ${item.title}`}
            onClick={(e) => {
              e.stopPropagation();
              onTick(e, item);
            }}
            className="relative flex h-[13px] w-[13px] shrink-0 cursor-pointer items-center justify-center rounded-[3px] border-[1.5px] after:absolute after:-inset-1.5"
            style={{
              borderColor: `var(--dl-tone-${item.tone})`,
              background: item.done ? `var(--dl-tone-${item.tone})` : "var(--dl-surface)",
            }}
          >
            {item.done && <Check className="h-2.5 w-2.5 text-[var(--dl-surface)]" strokeWidth={4} />}
          </button>
        )}
        <span
          data-item={item.key}
          {...(movable && moveKeys(item, onStep, onOpen))}
          className={`min-w-0 flex-1 truncate ${grab} ${
            item.done ? "text-[var(--dl-ink-3)] line-through" : "text-[var(--dl-ink)]"
          }`}
        >
          {item.title}
        </span>
      </div>
    );
  }

  return (
    <div
      {...drag}
      data-item={item.key}
      {...(movable && moveKeys(item, onStep, onOpen))}
      className={`flex w-full min-w-0 items-stretch gap-1.5 rounded-sm text-[12.5px] font-medium leading-[16px] transition-opacity ${grab} ${
        dragging ? "opacity-40" : ""
      }`}
    >
      <span aria-hidden="true" className="w-[3px] shrink-0 rounded-full" style={{ background: barFill(item.tone) }} />
      <span
        className={`line-clamp-2 min-w-0 [overflow-wrap:anywhere] ${
          item.done ? "text-[var(--dl-ink-3)] line-through" : "text-[var(--dl-ink)]"
        }`}
      >
        {item.title}
      </span>
    </div>
  );
}

/** "today at 19:00", "tomorrow", "Sunday", "on 13 Jan". */
function whenLabel(todayKey: string, date: string, startMin?: number) {
  const days = diffDays(todayKey, date);
  const day =
    days === 0 ? "today" : days === 1 ? "tomorrow" : days < 7 ? formatWeekday(date) : `on ${formatDayMonth(date)}`;
  return startMin === undefined ? day : `${day} at ${formatClock(startMin)}`;
}

/** The hero's "More" pill and its small menu. */
function MoreMenu({ items }: { items: { label: string; onSelect: () => void }[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const entries = () => [...(box.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];

  useEffect(() => {
    if (!open) return;
    entries()[0]?.focus({ preventScroll: true });
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", outside);
    return () => window.removeEventListener("pointerdown", outside);
  }, [open]);

  return (
    <div
      ref={box}
      className="relative"
      onKeyDown={(e) => {
        if (!open) return;
        if (e.key === "Escape" || e.key === "Tab") {
          setOpen(false);
          // Back to the pill first, so that Tab carries on from there
          button.current?.focus();
          return;
        }
        const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        const list = entries();
        const at = list.indexOf(document.activeElement as HTMLElement);
        list[(at + step + list.length) % list.length]?.focus();
      }}
    >
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="More calendar actions"
        onClick={() => setOpen(!open)}
        className="dl-scene-glass"
      >
        <Ellipsis className="h-4 w-4 sm:hidden" />
        <span className="hidden sm:inline">More</span>
        <ChevronDown className={`h-4 w-4 transition-transform duration-150 ${open ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.16 } }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            className="absolute left-0 top-[50px] z-30 w-[210px] sm:left-auto sm:right-0 rounded-[22px] border border-[var(--dl-line)] bg-[var(--dl-surface)] p-2 shadow-xl"
          >
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={() => {
                  setOpen(false);
                  button.current?.focus();
                  item.onSelect();
                }}
                className="block w-full cursor-pointer rounded-xl px-3 py-2.5 text-left text-[14px] font-semibold text-[var(--dl-ink)] hover:bg-[var(--dl-surface-2)] focus-visible:bg-[var(--dl-surface-2)]"
              >
                {item.label}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const POPOVER_WIDTH = 320;
const POPOVER_HEIGHT = 340;

/** Where a new entry is being added from, and where its small window goes. */
interface QuickAt {
  date: string;
  time: string;
  durationMin?: number;
  left: number;
  top: number;
}

/** The small add window that opens at the clicked day or hour. */
function QuickAdd({
  at,
  onClose,
  onAdd,
}: {
  at: QuickAt;
  onClose: () => void;
  onAdd: (entry: NewEntry, durationMin?: number) => void;
}) {
  const present = useIsPresent();
  const ref = useDialog<HTMLFormElement>(present, onClose);
  const [kind, setKind] = useState<"event" | "task">("event");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<Category>("Me");
  const [time, setTime] = useState(at.time);
  const [weekly, setWeekly] = useState(false);
  const heading = describeDate(at.date).long;
  const until = time !== "All day" && at.durationMin && at.durationMin !== 60 ? clockMin(time) + at.durationMin : null;

  useEffect(() => {
    if (!present) return;
    const outside = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener("pointerdown", outside);
    return () => window.removeEventListener("pointerdown", outside);
  }, [present, onClose, ref]);

  return (
    <motion.form
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label={`Add to ${heading}`}
      initial={{ opacity: 0, scale: 0.97, y: 6 }}
      animate={{ opacity: 1, scale: 1, y: 0, transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] } }}
      exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.12 } }}
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim() || !present) return;
        onAdd(
          {
            title: title.trim(),
            category,
            kind,
            time: time === "All day" ? undefined : time,
            weekly: kind === "event" && weekly,
          },
          at.durationMin
        );
        onClose();
      }}
      className="absolute space-y-3 rounded-[22px] border border-[var(--dl-line)] bg-[var(--dl-surface)] p-4 shadow-2xl"
      style={{ left: at.left, top: at.top, width: POPOVER_WIDTH, maxWidth: "100%" }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12.5px] font-semibold text-[var(--dl-ink-3)]">{heading}</span>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="-mr-1 cursor-pointer rounded-lg p-1 text-[var(--dl-ink-2)] hover:bg-[var(--dl-surface-2)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="grid grid-cols-2 rounded-full bg-[var(--dl-surface-2)] p-1">
        {(["event", "task"] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
            className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full py-1.5 text-[12.5px] font-semibold capitalize transition-colors ${
              kind === k ? "bg-[var(--dl-raised)] text-[var(--dl-ink)] shadow-sm" : "text-[var(--dl-ink-3)]"
            }`}
          >
            {k === "event" ? <CalendarPlus className="h-3.5 w-3.5" /> : <SquareCheck className="h-3.5 w-3.5" />}
            {k}
          </button>
        ))}
      </div>
      <input
        data-autofocus
        type="text"
        maxLength={120}
        autoComplete="off"
        aria-label={`New ${kind} title`}
        placeholder={kind === "event" ? "Name the event" : "Name the task"}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className="dl-input"
      />
      <div role="group" aria-label="Category" className="flex flex-wrap gap-1.5">
        {CATEGORIES.map((c) => (
          <button
            key={c.key}
            type="button"
            aria-pressed={category === c.key}
            onClick={() => setCategory(c.key)}
            className="inline-flex h-[27px] cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-semibold transition-colors"
            style={
              category === c.key
                ? { background: `var(--dl-soft-${c.tone})`, borderColor: "transparent", color: `var(--dl-tone-${c.tone})` }
                : { borderColor: "var(--dl-line)", color: "var(--dl-ink-3)" }
            }
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: `var(--dl-tone-${c.tone})` }} />
            {c.key}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <select
          aria-label="Time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          className="dl-input !w-[110px] shrink-0 cursor-pointer"
        >
          {timeChoices(at.time).map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <button
          type="submit"
          disabled={!title.trim()}
          className="dl-btn-primary h-10 flex-1 cursor-pointer rounded-full text-[13px] font-semibold disabled:cursor-not-allowed disabled:opacity-50"
        >
          Add {kind}
        </button>
      </div>
      {kind === "event" && (
        <label className="flex cursor-pointer items-center gap-2 text-[12.5px] font-medium text-[var(--dl-ink)] pointer-coarse:min-h-[44px]">
          <input
            type="checkbox"
            checked={weekly}
            onChange={(e) => setWeekly(e.target.checked)}
            className="h-4 w-4 accent-[var(--dl-primary)]"
          />
          Every week, for 26 weeks
        </label>
      )}
      {until !== null && <p className="text-[11.5px] text-[var(--dl-ink-3)]">Until {formatClock(until)}</p>}
    </motion.form>
  );
}

type DragItem = { type: "event"; item: CalItem } | { type: "unscheduled"; title: string };

export function CalendarView() {
  const {
    state,
    saveItem,
    change,
    addCalendarEvent,
    deleteCalendarEvent,
    toggleCalendarEvent,
    toggleTask,
    deleteTask,
    payBill,
    setActiveView,
    toast,
    showToast,
    dismissToast,
    setEditing,
    todayKey,
  } = usePlanner();
  const now = useNow(60 * 1000);
  const [viewMode, setViewMode] = useState<"month" | "week">("month");
  const [hidden, setHidden] = useState<Category[]>([]);
  const [selectedDate, setSelectedDate] = useFollowToday(todayKey);
  // Which month (or week) is on screen
  const [cursor, setCursor] = useFollowToday(todayKey);
  const [dragItem, setDragItem] = useState<DragItem | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [expandedDate, setExpandedDate] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [day, setDay] = useState<{ expanded: string | null; focusAdd: boolean } | null>(null);
  const [sheet, setSheet] = useState<"coming" | "undated" | "import" | null>(null);
  const firstDay = prefsOf(state).weekStart;

  const shownMonth = monthKey(cursor);
  const monthCells = useMemo(() => gridMonth(`${shownMonth}-01`, firstDay), [shownMonth, firstDay]);
  const weekDates = gridWeek(cursor, firstDay);

  // `now` moves every minute, so only rebuild when the planner data changes
  const itemsByDate = useMemo(
    () =>
      buildItems(state, todayKey, [
        ...new Set(
          // A year ahead, so "Coming up" has every bill and birthday whatever month is on screen
          [...monthCells, ...gridWeek(cursor, firstDay), ...Array.from({ length: 13 }, (_, i) => monthsOn(todayKey, i))].map(monthKey)
        ),
      ]),
    [state, todayKey, monthCells, cursor, firstDay]
  );
  const itemsOn = (date: string) =>
    (itemsByDate.get(date) ?? []).filter((i) => !hidden.includes(i.category));

  const monthItems = [...itemsByDate].filter(([date]) => monthKey(date) === shownMonth);
  const countFor = (cat: Category) =>
    monthItems.reduce((n, [, items]) => n + items.filter((i) => i.category === cat).length, 0);
  const monthTotal = monthItems.reduce((n, [, items]) => n + items.length, 0);
  const busiest = monthItems.reduce<[string, number]>(
    (best, [date, items]) => (items.length > best[1] ? [date, items.length] : best),
    ["", 0]
  );
  // Days of the shown month with nothing timed running past 18:00
  const freeEvenings = Array.from({ length: daysInMonth(cursor) }, (_, i) =>
    addDays(`${shownMonth}-01`, i)
  ).filter(
    (date) =>
      !(itemsByDate.get(date) ?? []).some(
        (i) => i.startMin !== undefined && i.startMin + i.durationMin > 18 * 60
      )
  ).length;
  const coming: DayItem[] = [...itemsByDate]
    .filter(([date]) => date > todayKey)
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([date, items]) => items.filter((i) => !hidden.includes(i.category)).map((item) => ({ date, item })));

  /** Opens a day, with one of its rows unfolded if asked. */
  const openDay = (date: string, expanded: string | null = null, focusAdd = false) => {
    setSheet(null);
    setSelectedDate(date);
    setDay({ expanded, focusAdd });
  };
  // A day asked for from elsewhere (the command palette), on arrival or while the page is open
  useEffect(() => {
    const openAsked = () => {
      const date = takeRequestedDay();
      if (!date) return;
      setSheet(null);
      setQuick(null);
      setReviewOpen(false);
      setCursor(date);
      setSelectedDate(date);
      setDay({ expanded: null, focusAdd: false });
    };
    openAsked();
    return onDayRequested(openAsked);
  }, [setCursor, setSelectedDate]);
  const addUpcoming = () => {
    const date = selectedDate <= todayKey ? addDays(todayKey, 1) : selectedDate;
    setCursor(date);
    openDay(date, null, true);
  };

  const selected = describeDate(selectedDate);
  const deletable = (item: CalItem) =>
    item.source === "task" ||
    (item.source === "event" && state.calendarEvents.some((e) => e.id === item.id && canDeleteEvent(e)));
  const deleteItem = (item: CalItem) => (item.source === "task" ? deleteTask(item.id) : deleteCalendarEvent(item.id));

  const nowMin = now.getHours() * 60 + now.getMinutes();
  const { firstHour, lastHour } = weekHours(weekDates.flatMap((date) => itemsByDate.get(date) ?? []));
  const weekTop = (min: number) => ((min - firstHour * 60) / 60) * HOUR_PX;
  const weekHeight = (lastHour - firstHour) * HOUR_PX;

  const root = useRef<HTMLDivElement>(null);
  const [quick, setQuick] = useState<QuickAt | null>(null);
  const closeQuick = useCallback(() => setQuick(null), []);

  /** Opens the small add window beside a point of the page: above it, or below where there is no room. */
  const openQuick = (date: string, x: number, top: number, bottom: number, time = "All day", durationMin?: number) => {
    const box = root.current?.getBoundingClientRect();
    if (!box) return;
    const view = root.current?.closest("main")?.getBoundingClientRect();
    const min = (view?.top ?? 0) + 8;
    const max = (view?.bottom ?? window.innerHeight) - POPOVER_HEIGHT - 8;
    const above = top - POPOVER_HEIGHT - 6;
    const y = Math.max(min, Math.min(max, above >= min ? above : bottom + 6));
    setSelectedDate(date);
    setQuick({
      date,
      time,
      durationMin,
      left: Math.max(0, Math.min(box.width - POPOVER_WIDTH, x - box.left - POPOVER_WIDTH / 2)),
      top: y - box.top,
    });
  };
  const openQuickAt = (date: string, el: Element) => {
    const r = el.getBoundingClientRect();
    openQuick(date, r.left + r.width / 2, r.top, r.bottom);
  };

  // Drawing a time range on an empty part of the week grid
  const [draw, setDraw] = useState<{ date: string; from: number; to: number } | null>(null);
  const minuteAt = (e: React.PointerEvent | React.MouseEvent, step: number) => {
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
    const min = firstHour * 60 + Math.floor(((y / HOUR_PX) * 60) / step) * step;
    return Math.max(firstHour * 60, Math.min(lastHour * 60 - step, min));
  };
  const addInSlot = (e: React.MouseEvent, date: string, from: number, durationMin?: number) =>
    openQuick(date, e.clientX, e.clientY - 12, e.clientY + 12, formatClock(from), durationMin);

  // Pulling the bottom edge of an event to make it longer or shorter
  const [resize, setResize] = useState<{ id: string; y: number; from: number; to: number } | null>(null);
  // Not where the block is drawn shorter than the event really is, or pulling it would cut the event down
  const resizable = (item: CalItem) =>
    item.source === "event" &&
    deletable(item) &&
    state.calendarEvents.some((e) => e.id === item.id && eventLength(e).durationMin === item.durationMin);
  const endResize = () => {
    const event = resize && state.calendarEvents.find((e) => e.id === resize.id);
    setResize(null);
    if (!resize || !event?.time || resize.to === resize.from) return;
    saveItem({
      kind: "event",
      id: event.id,
      values: {
        title: eventLength(event).title,
        date: event.date,
        time: event.time,
        durationMin: resize.to,
        category: event.category,
      },
    });
  };

  const [printRun, setPrintRun] = useState(0);
  useEffect(() => {
    if (!printRun) return;
    const done = () => setPrintRun(0);
    window.addEventListener("afterprint", done);
    window.print();
    return () => window.removeEventListener("afterprint", done);
  }, [printRun]);

  // The next thing still ahead, for the line under the title
  let next: { date: string; item: CalItem } | undefined;
  for (const [date, items] of [...itemsByDate].sort(([a], [b]) => a.localeCompare(b))) {
    if (date < todayKey) continue;
    const item = items.find(
      (i) => !i.done && i.source !== "task" && (date > todayKey || (i.startMin !== undefined && i.startMin > nowMin))
    );
    if (item) {
      next = { date, item };
      break;
    }
  }
  /** The week of a month view is the one that holds the picked day, if it is in the month on screen. */
  const showPickedWeek = () => {
    if (viewMode === "month" && monthKey(selectedDate) === shownMonth) setCursor(selectedDate);
  };

  const toggleItem = (e: React.MouseEvent, item: CalItem) => {
    if (item.source === "task") toggleTask(item.id);
    else if (item.billId) payBill(item.billId);
    else toggleCalendarEvent(item.id);
    if (!item.done) triggerBurst(e, "Done! ✨", 760);
  };

  const endDrag = () => {
    setDragItem(null);
    setDropTarget(null);
  };

  // A moved event is drawn again in its new day, so focus has to follow it there.
  // The screen can redraw before the move shows, so wait for a copy that is not the old one.
  const refocus = useRef<{ key: string; old: Element | null } | null>(null);
  useLayoutEffect(() => {
    const wanted = refocus.current;
    if (!wanted) return;
    const copy = document.querySelector<HTMLElement>(`[data-item="${CSS.escape(wanted.key)}"]`);
    if (!copy || copy === wanted.old) return;
    copy.focus();
    refocus.current = null;
  });

  /** The Undo of a pop-up: takes the change back and puts the pop-up away. */
  const undoes = (fn: (s: PlannerState) => PlannerState | null) => ({
    label: "Undo",
    run: () => {
      change(fn);
      dismissToast();
    },
  });

  const said = (slot: ev.Slot) => `${describeDate(slot.date).long}${slot.time ? `, ${slot.time}` : ""}`;
  /** A run of key presses on one event is undone in one step, to where it began. */
  const run = useRef<{ id: string; from: ev.Slot; last: ev.Slot } | null>(null);

  /** Moves an event to a day and time, with one Undo. */
  const move = (id: string, to: ev.Slot, byKeys = false) => {
    const event = state.calendarEvents.find((e) => e.id === id);
    if (!event || (event.date === to.date && event.time === to.time)) return;
    const here = { date: event.date, time: event.time };
    const going =
      byKeys && run.current?.id === id && run.current.last.date === here.date && run.current.last.time === here.time;
    const from = going ? run.current!.from : here;
    run.current = byKeys ? { id, from, last: to } : null;
    change((s) => ev.moveEvent(s, id, to));
    announce(`${event.title} moved to ${said(to)}`);
    showToast({
      title: "Event moved",
      subtitle: `${event.title} → ${said(to)}`,
      tone: event.tone,
      icon: "check",
      action: undoes((s) => ev.undoMove(s, id, from, to)),
    });
  };

  const stepItem = (item: CalItem, days: number) => {
    const event = state.calendarEvents.find((e) => e.id === item.id);
    if (!event) return;
    const to = addDays(event.date, days);
    refocus.current = { key: item.key, old: document.activeElement };
    // Follow the event when it leaves the month or week on screen
    if (viewMode === "month" ? monthKey(to) !== shownMonth : !weekDates.includes(to)) setCursor(to);
    setSelectedDate(to);
    setExpandedDate(to);
    move(item.id, { date: to, time: event.time }, true);
  };

  const nudgeItem = (item: CalItem, minutes: number) => {
    const event = state.calendarEvents.find((e) => e.id === item.id);
    if (!event || item.startMin === undefined) return;
    const time = formatClock(Math.max(0, Math.min(24 * 60 - 15, item.startMin + minutes)));
    refocus.current = { key: item.key, old: null };
    move(item.id, { date: event.date, time }, true);
  };

  const weekDrag = useWeekDrag({
    hourPx: HOUR_PX,
    firstHour,
    lastHour,
    onDrop: (d: WeekDrag) => move(d.item.id, { date: d.date, time: formatClock(d.startMin) }),
  });

  const schedule = (title: string, date: string) => {
    const id = newId("ce");
    const index = state.unscheduled.indexOf(title);
    change((s) => ev.scheduleTitle(s, title, date, id));
    announce(`${title} scheduled on ${describeDate(date).long}`);
    showToast({
      title: "Scheduled",
      subtitle: `${title} → ${describeDate(date).long}`,
      tone: "blue",
      icon: "check",
      action: undoes((s) => ev.undoSchedule(s, title, id, index)),
    });
  };

  /** Adds several events as one change, with one Undo. */
  const addMany = (events: ImportedEvent[], title: string, subtitle: string) => {
    const added = ev.withIds(events, newId("ce"));
    change((s) => ev.addEvents(s, added));
    showToast({
      title,
      subtitle,
      tone: "blue",
      icon: "check",
      action: undoes((s) => ev.removeEvents(s, added.map((e) => e.id))),
    });
  };

  const addOn = (date: string, { title, category, kind, time, weekly }: NewEntry, durationMin?: number) => {
    if (!weekly) return addCalendarEvent(title, date, category, kind, time, durationMin);
    const first: ImportedEvent = {
      title,
      date,
      category,
      tone: CATEGORY_TONE[category],
      kind,
      ...(time ? { time } : {}),
      ...(time && durationMin && durationMin !== 60 ? { durationMin } : {}),
    };
    addMany(ev.weeklySeries(first), "Weekly event added", `${title} · every week for 26 weeks`);
  };

  const setWeekly = (item: CalItem, on: boolean) => {
    const id = item.id;
    const result = on ? ev.startWeekly(state, id) : ev.stopWeekly(state, id);
    if (!result) return;
    const undo =
      "added" in result
        ? (s: PlannerState) => ev.undoStartWeekly(s, id, result.added)
        : (s: PlannerState) => ev.undoStopWeekly(s, id, result.removed);
    change((s) => (on ? ev.startWeekly(s, id) : ev.stopWeekly(s, id))?.state ?? null);
    showToast({
      title: on ? "Repeats every week" : "No longer repeats",
      subtitle: on ? `${item.title} · for the next 26 weeks` : `${item.title} · later weeks removed`,
      tone: item.tone,
      icon: "check",
      action: undoes(undo),
    });
  };

  const dayActions: DayActions = {
    eventOf: (item) =>
      item.source === "event"
        ? state.calendarEvents.find((e) => e.id === item.id && canDeleteEvent(e))
        : undefined,
    deletable,
    onDelete: deleteItem,
    onToggle: toggleItem,
    onEdit: (item) => setEditing({ kind: item.source === "task" ? "task" : "event", id: item.id }),
    onMove: (item, date, time) => {
      move(item.id, { date, time });
      setSelectedDate(date);
      setCursor(date);
    },
    onWeekly: setWeekly,
    onOpenToday: () => setActiveView("today"),
  };

  const dropOn = (date: string) => {
    if (dragItem?.type === "unscheduled") schedule(dragItem.title, date);
    else if (dragItem && !itemsByDate.get(date)?.some((i) => i.key === dragItem.item.key)) {
      const event = state.calendarEvents.find((e) => e.id === dragItem.item.id);
      if (event) move(event.id, { date, time: event.time });
    }
    endDrag();
  };

  // Shared by month cells and week columns
  const dropZone = (date: string) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!dragItem) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      if (dropTarget !== date) setDropTarget(date);
    },
    onDragLeave: (e: React.DragEvent) => {
      // Ignore leave events fired when moving onto a child of the same zone
      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
      setDropTarget((d) => (d === date ? null : d));
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      dropOn(date);
    },
  });

  const pillProps = (item: CalItem) => ({
    item,
    dragging: dragItem?.type === "event" && dragItem.item.key === item.key,
    onDragStart: (it: CalItem) => setDragItem({ type: "event", item: it }),
    onDragEnd: endDrag,
    onStep: stepItem,
    onOpen: (it: CalItem) => openDay(dateOf(it) ?? selectedDate, it.key),
  });
  const dateOf = (item: CalItem) =>
    [...itemsByDate].find(([, items]) => items.some((i) => i.key === item.key))?.[0];

  return (
    <div ref={root} className="relative space-y-5 max-w-[1040px] mx-auto anim-in">
      <SceneBanner
        title={
          viewMode === "month" ? (
            <>
              {formatMonth(cursor)} <span className="text-[0.56em]">{cursor.slice(0, 4)}</span>
            </>
          ) : (
            <span className="text-[0.7em]">{`${formatDayMonth(weekDates[0])} – ${formatDayMonth(weekDates[6])}`}</span>
          )
        }
        line={next ? `${next.item.title}, ${whenLabel(todayKey, next.date, next.item.startMin)}` : "Nothing coming up"}
        motif={CalendarMotif}
        control={
          <>
            <div className="dl-scene-glass">
              {(["month", "week"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={viewMode === m}
                  onClick={() => {
                    if (m === "week") showPickedWeek();
                    setViewMode(m);
                  }}
                  className="capitalize"
                >
                  {m}
                </button>
              ))}
            </div>
            <button
              type="button"
              aria-label={`Previous ${viewMode}`}
              onClick={() => setCursor(viewMode === "month" ? shiftMonth(cursor, -1) : addDays(cursor, -7))}
              className="dl-scene-glass !px-0"
            >
              <ChevronLeft className="h-[18px] w-[18px]" />
            </button>
            <button
              type="button"
              aria-label={`Next ${viewMode}`}
              onClick={() => setCursor(viewMode === "month" ? shiftMonth(cursor, 1) : addDays(cursor, 7))}
              className="dl-scene-glass !px-0"
            >
              <ChevronRight className="h-[18px] w-[18px]" />
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedDate(todayKey);
                setCursor(todayKey);
              }}
              className="dl-scene-glass"
            >
              Today
            </button>
            <MoreMenu
              items={[
                { label: "Weekly review", onSelect: () => setReviewOpen(true) },
                { label: "Bring in a calendar file", onSelect: () => setSheet("import") },
                {
                  label: "Print this week",
                  onSelect: () => {
                    showPickedWeek();
                    setPrintRun((n) => n + 1);
                  },
                },
              ]}
            />
          </>
        }
      />

      <section className="dl-card !rounded-[28px] px-2 py-4 sm:px-4">
        {viewMode === "month" ? (
          <div key={shownMonth} className="dl-cal-grid-in">
            <div aria-hidden="true" className="grid grid-cols-7 pb-2 pt-1 text-[13px] font-medium text-[var(--dl-ink-2)]">
              {monthCells.slice(0, 7).map((date) => formatWeekday(date).slice(0, 3)).map((d) => (
                <div key={d} className="text-center sm:px-2.5 sm:text-left">
                  <span className="sm:hidden">{d[0]}</span>
                  <span className="hidden sm:inline">{d}</span>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {monthCells.map((date, index) => {
                const { day, long, dayMonth } = describeDate(date);
                const inMonth = monthKey(date) === shownMonth;
                const isToday = date === todayKey;
                const isSel = date === selectedDate;
                const isPast = date < todayKey;
                const items = itemsOn(date);
                const done = items.filter((i) => i.done).length;
                const note = isToday
                  ? items.length && `${items.length} ${items.length === 1 ? "plan" : "plans"}`
                  : isPast && done && `${done} done`;
                // A line saying how many takes the place of one entry
                const room = note ? MAX_PILLS - 1 : MAX_PILLS;
                const faded = (isPast || !inMonth) && !isSel && dropTarget !== date;
                return (
                  <div
                    key={date}
                    role="button"
                    tabIndex={0}
                    data-date={date}
                    aria-pressed={isSel}
                    aria-label={`${long}, ${items.length} ${items.length === 1 ? "item" : "items"}`}
                    onClick={() => openDay(date)}
                    onKeyDown={(e) => {
                      if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                        e.preventDefault();
                        openDay(date);
                      }
                    }}
                    {...dropZone(date)}
                    className={`group relative flex min-h-[62px] min-w-0 cursor-pointer select-none flex-col items-center gap-1 px-0.5 py-1.5 transition-colors duration-150 sm:min-h-[112px] sm:items-stretch sm:px-2.5 sm:py-2 ${
                      index >= 7 ? "border-t border-[var(--dl-line)]" : ""
                    } ${
                      dropTarget === date
                        ? "bg-[var(--dl-primary-soft)] outline-dashed outline-1 -outline-offset-1 outline-[var(--dl-primary)]"
                        : isSel && !isToday
                        ? "bg-[var(--dl-primary-soft)]/60"
                        : "hover:bg-[var(--dl-surface-2)]"
                    }`}
                  >
                    <div className="flex h-8 items-center justify-center sm:justify-between">
                      <span
                        className={`inline-flex h-8 items-center text-[15px] font-semibold ${
                          isToday
                            ? "w-8 justify-center rounded-full text-white"
                            : faded
                            ? "text-[var(--dl-ink-3)] opacity-60"
                            : "text-[var(--dl-ink)]"
                        }`}
                        style={isToday ? { background: "var(--dl-fill)", color: "var(--dl-on-fill)" } : undefined}
                      >
                        {day}
                      </span>
                      <button
                        type="button"
                        aria-label={`Add to ${dayMonth}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          openQuickAt(date, e.currentTarget);
                        }}
                        className="hidden h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[var(--dl-primary)] opacity-0 transition-opacity duration-150 focus-visible:opacity-100 group-hover:opacity-100 sm:flex"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                    {/* A phone has no room for words: one dot for each of the first three */}
                    <div aria-hidden="true" className={`flex h-1.5 gap-1 sm:hidden ${faded ? "opacity-45" : ""}`}>
                      {items.slice(0, 3).map((item) => (
                        <span
                          key={item.key}
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ background: `var(--dl-tone-${item.tone})` }}
                        />
                      ))}
                    </div>
                    <div className={`hidden w-full min-w-0 space-y-1.5 sm:block ${faded ? "opacity-50" : ""}`}>
                      {!!note && (
                        <div className={`text-[12.5px] font-semibold ${isToday ? "text-[var(--dl-primary)]" : "text-[var(--dl-ink-3)]"}`}>
                          {note}
                        </div>
                      )}
                      {(expandedDate === date ? items : items.slice(0, room)).map((item) => (
                        <ItemPill key={item.key} {...pillProps(item)} />
                      ))}
                      {items.length > room && (
                        <button
                          type="button"
                          aria-expanded={expandedDate === date}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedDate(date);
                            setExpandedDate(expandedDate === date ? null : date);
                          }}
                          className="block cursor-pointer pl-[9px] text-[11px] font-semibold leading-[14px] text-[var(--dl-ink-3)] hover:text-[var(--dl-primary)]"
                        >
                          {expandedDate === date ? "Show less" : `+${items.length - room} more`}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* Week view: all-day row on top, timed items on an hour grid */
          <div key={weekDates[0]} ref={weekDrag.holdStill} className="dl-cal-grid-in dl-hscroll overflow-x-auto">
            <div className="grid min-w-[700px] grid-cols-[54px_repeat(7,minmax(0,1fr))] gap-x-1.5">
              <div />
              {weekDates.map((date) => {
                const isToday = date === todayKey;
                const isSel = date === selectedDate;
                const { day, weekday } = describeDate(date);
                return (
                  <button
                    key={date}
                    type="button"
                    onClick={() => openDay(date)}
                    aria-pressed={isSel}
                    className="mb-1.5 flex cursor-pointer flex-col items-center gap-1 rounded-xl py-1.5 transition-colors hover:bg-[var(--dl-surface-2)]"
                  >
                    <span className="text-[13px] font-medium text-[var(--dl-ink-2)]">{weekday.slice(0, 3)}</span>
                    <span
                      className={`flex h-9 w-9 items-center justify-center rounded-full text-[18px] font-semibold ${
                        isToday
                          ? "text-white"
                          : isSel
                          ? "bg-[var(--dl-primary-soft)] text-[var(--dl-primary)]"
                          : "text-[var(--dl-ink)]"
                      }`}
                      style={isToday ? { background: "var(--dl-fill)", color: "var(--dl-on-fill)" } : undefined}
                    >
                      {day}
                    </span>
                  </button>
                );
              })}

              <div className="flex h-[34px] items-center justify-end pr-2 text-[12px] text-[var(--dl-ink-2)]">
                All day
              </div>
              {weekDates.map((date) => {
                // One line unless it is opened; bills come first, as they can be ticked off here
                const allDay = itemsOn(date)
                  .filter((i) => i.startMin === undefined)
                  .sort((a, z) => Number(z.category === "Money") - Number(a.category === "Money"));
                const opened = expandedDate === date;
                return (
                  <div
                    key={date}
                    {...dropZone(date)}
                    className={`flex min-h-[34px] min-w-0 gap-1 self-start rounded-[10px] p-1 transition-colors ${
                      opened ? "flex-col" : "items-center"
                    } ${
                      dropTarget === date
                        ? "bg-[var(--dl-primary-soft)] ring-1 ring-inset ring-[var(--dl-primary)]"
                        : "bg-[var(--dl-surface-2)]"
                    }`}
                  >
                    {(opened ? allDay : allDay.slice(0, 1)).map((item) => (
                      <ItemPill key={item.key} {...pillProps(item)} onTick={toggleItem} />
                    ))}
                    {allDay.length > 1 && (
                      <button
                        type="button"
                        aria-expanded={opened}
                        aria-label={opened ? "Show less" : `${allDay.length - 1} more all day on ${describeDate(date).long}`}
                        onClick={() => setExpandedDate(opened ? null : date)}
                        className="shrink-0 cursor-pointer rounded px-0.5 text-[11px] font-semibold text-[var(--dl-ink-3)] hover:text-[var(--dl-primary)]"
                      >
                        {opened ? "Show less" : `+${allDay.length - 1}`}
                      </button>
                    )}
                  </div>
                );
              })}

              <div className="relative mt-2" style={{ height: weekHeight }}>
                {Array.from({ length: lastHour - firstHour }, (_, i) => (
                  <span
                    key={i}
                    className="absolute right-2 -translate-y-1/2 text-[12px] tabular-nums text-[var(--dl-ink-2)]"
                    style={{ top: i * HOUR_PX }}
                  >
                    {pad(i + firstHour)}:00
                  </span>
                ))}
              </div>
              {weekDates.map((date, column) => (
                <div
                  key={date}
                  data-week-col={date}
                  {...dropZone(date)}
                  onPointerDown={(e) => {
                    // A finger scrolls here, so drawing is for a mouse or pen; a tap is a click
                    if (e.target !== e.currentTarget || e.button !== 0 || e.pointerType === "touch") return;
                    e.preventDefault();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    const from = minuteAt(e, 15);
                    setDraw({ date, from, to: from });
                  }}
                  onPointerMove={(e) => {
                    if (draw?.date !== date) return;
                    const to = minuteAt(e, 15);
                    if (to !== draw.to) setDraw({ ...draw, to });
                  }}
                  onPointerUp={(e) => {
                    if (draw?.date !== date) return;
                    setDraw(null);
                    const drawn = draw.to !== draw.from;
                    const from = drawn ? Math.min(draw.from, draw.to) : Math.floor(draw.from / 30) * 30;
                    addInSlot(e, date, from, drawn ? Math.abs(draw.to - draw.from) + 15 : undefined);
                  }}
                  onPointerCancel={() => setDraw(null)}
                  onClick={(e) => {
                    const touch = (e.nativeEvent as PointerEvent).pointerType === "touch";
                    if (touch && e.target === e.currentTarget) addInSlot(e, date, minuteAt(e, 30));
                  }}
                  className={`relative mt-2 min-w-0 cursor-pointer select-none transition-colors ${
                    dropTarget === date
                      ? "bg-[var(--dl-primary-soft)]/70"
                      : date === todayKey
                      ? "bg-[var(--dl-surface-2)]"
                      : ""
                  }`}
                  style={{
                    height: weekHeight,
                    backgroundImage: `repeating-linear-gradient(to bottom, var(--dl-line) 0 1px, transparent 1px ${HOUR_PX}px)`,
                  }}
                >
                  {layoutLanes(itemsOn(date)).map(({ item, start, lane, lanes }, index) => {
                    const length = resize && resize.id === item.id && item.source === "event" ? resize.to : item.durationMin;
                    const top = Math.max(0, weekTop(start));
                    const bottom = Math.min(weekHeight, weekTop(start + length));
                    if (bottom <= top) return null;
                    const movable = item.source === "event";
                    const resizing = movable && resize?.id === item.id;
                    const lifted = weekDrag.drag?.item.key === item.key;
                    const dragProps = movable && !resizing ? weekDrag.handlers(item, date, start) : undefined;
                    return (
                      <div
                        key={item.key}
                        data-item={item.key}
                        {...(movable && moveKeys(item, stepItem, (it) => openDay(date, it.key), nudgeItem))}
                        {...dragProps}
                        onClick={() => !weekDrag.wasDragged() && openDay(date, item.key)}
                        onContextMenu={(e) => movable && e.preventDefault()}
                        title={`${formatClock(start)} ${item.title}`}
                        className={`dl-cal-ev absolute overflow-hidden rounded-xl px-2 text-[12px] text-white ${
                          bottom - top < 38 ? "py-px leading-[14px]" : "py-1 leading-[15px]"
                        } ${
                          movable ? "cursor-grab select-none active:cursor-grabbing" : "cursor-pointer"
                        } ${lifted ? "opacity-40" : item.done ? "opacity-60" : ""} ${resizing ? "z-10 shadow-lg" : ""}`}
                        style={{
                          left: `calc(${(lane / lanes) * 100}% + 2px)`,
                          width: `calc(${100 / lanes}% - 4px)`,
                          top: top + 1,
                          height: bottom - top - 2,
                          background: FILL[item.tone],
                          animationDelay: `${(column + index) * 30}ms`,
                        }}
                      >
                        <div className={`truncate font-semibold ${item.done ? "line-through" : ""}`}>{item.title}</div>
                        <div className="truncate">
                          {formatClock(start)}
                          {resizing && `–${formatClock(start + length)}`}
                        </div>
                        {resizable(item) && (
                          <div
                            aria-hidden="true"
                            data-resize
                            // The click that ends a resize must not open the day
                            onClick={(e) => e.stopPropagation()}
                            onPointerDown={(e) => {
                              if (e.button !== 0) return;
                              e.preventDefault();
                              e.stopPropagation();
                              e.currentTarget.setPointerCapture(e.pointerId);
                              setResize({ id: item.id, y: e.clientY, from: item.durationMin, to: item.durationMin });
                            }}
                            onPointerMove={(e) => {
                              if (!resizing) return;
                              const moved = Math.round((((e.clientY - resize.y) / HOUR_PX) * 60) / 15) * 15;
                              const to = Math.max(15, Math.min(24 * 60 - start, resize.from + moved));
                              if (to !== resize.to) setResize({ ...resize, to });
                            }}
                            onPointerUp={() => resizing && endResize()}
                            onPointerCancel={() => setResize(null)}
                            className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize touch-none"
                          />
                        )}
                      </div>
                    );
                  })}
                  {weekDrag.drag?.date === date && (
                    <div
                      aria-hidden="true"
                      data-drag-preview
                      className="pointer-events-none absolute inset-x-0.5 z-20 rounded-xl px-2 py-1 text-[12px] text-white shadow-xl"
                      style={{
                        top: weekTop(weekDrag.drag.startMin) + 1,
                        height: Math.max(22, (weekDrag.drag.item.durationMin / 60) * HOUR_PX - 2),
                        background: FILL[weekDrag.drag.item.tone],
                      }}
                    >
                      <span className="block w-fit rounded-full bg-white px-1.5 text-[11px] font-bold tabular-nums text-[#0e1530]">
                        {formatClock(weekDrag.drag.startMin)}–
                        {formatClock(weekDrag.drag.startMin + weekDrag.drag.item.durationMin)}
                      </span>
                      <span className="block truncate font-semibold">{weekDrag.drag.item.title}</span>
                    </div>
                  )}
                  {draw?.date === date && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0.5 rounded-xl border border-[var(--dl-primary)] bg-[var(--dl-primary-soft)]/80 px-2 py-1 text-[11px] font-semibold text-[var(--dl-primary)]"
                      style={{
                        top: weekTop(Math.min(draw.from, draw.to)),
                        height: ((Math.abs(draw.to - draw.from) + 15) / 60) * HOUR_PX,
                      }}
                    >
                      {formatClock(Math.min(draw.from, draw.to))}
                    </div>
                  )}
                  {date === todayKey && weekTop(nowMin) >= 0 && weekTop(nowMin) <= weekHeight && (
                    <div
                      className="pointer-events-none absolute inset-x-0 z-10 flex -translate-y-1/2 items-center"
                      style={{ top: weekTop(nowMin) }}
                    >
                      <span className="-ml-1 h-2 w-2 rounded-full bg-[#e5486a]" />
                      <span className="h-[2px] flex-1 bg-[#e5486a]" />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* The colours: each one can be switched off */}
        <div className="mt-2 border-t border-[var(--dl-line)] px-2 pt-3">
          <div role="group" aria-label="Categories shown" className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((c) => {
              const off = hidden.includes(c.key);
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setHidden(off ? hidden.filter((x) => x !== c.key) : [...hidden, c.key])}
                  aria-pressed={!off}
                  className={`inline-flex cursor-pointer items-center gap-2 rounded-full px-2.5 py-1.5 text-[13px] font-medium hover:bg-[var(--dl-surface-2)] pointer-coarse:min-h-[44px] ${
                    off ? "text-[var(--dl-ink-3)] line-through" : "text-[var(--dl-ink)]"
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ background: off ? "var(--dl-ink-3)" : `var(--dl-tone-${c.tone})` }}
                  />
                  {c.key}
                  <span className="text-[var(--dl-ink-3)]">{countFor(c.key)}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 px-2.5 text-[12px] text-[var(--dl-ink-2)]">
            {formatMonth(cursor)}: {monthTotal} {monthTotal === 1 ? "entry" : "entries"}
            {busiest[0] && ` · busiest on the ${describeDate(busiest[0]).day} (${busiest[1]})`} · {freeEvenings} free evenings
          </p>
          <p className="mt-1 hidden px-2.5 text-[11.5px] text-[var(--dl-ink-3)] sm:block">
            {viewMode === "month"
              ? "Click a day to open it, or its + to add · drag your events to another day"
              : "Drag an event to another day or time · click or draw on the hours to add · pull a lower edge to change its length"}
          </p>
        </div>
      </section>

      <section aria-label="At a glance" className="grid grid-cols-1 items-stretch gap-5 md:grid-cols-3">
        <ComingUpCard today={todayKey} coming={coming} onOpen={() => setSheet("coming")} onAdd={addUpcoming} />
        <UndatedCard
          titles={state.unscheduled}
          onOpen={() => setSheet("undated")}
          onDragStart={(e, title) => {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", title);
            setDragItem({ type: "unscheduled", title });
          }}
          onDragEnd={endDrag}
        />
        <ReviewCard onOpen={() => setReviewOpen(true)} />
      </section>

      <DayDrawer
        open={day !== null}
        date={selectedDate}
        today={todayKey}
        items={day ? itemsOn(selectedDate) : []}
        hidden={hidden}
        expanded={day?.expanded ?? null}
        focusAdd={day?.focusAdd ?? false}
        onDate={(date) => {
          setSelectedDate(date);
          setCursor(date);
        }}
        onExpand={(expanded) => setDay((d) => d && { ...d, expanded })}
        onAdd={(entry) => addOn(selectedDate, entry)}
        onClose={() => setDay(null)}
        actions={dayActions}
        undo={toast?.action && { title: toast.title, run: toast.action.run }}
      />
      <Sheet open={sheet === "coming"} title="Coming up" note="The next 30 days, from every page" onClose={() => setSheet(null)}>
        <ComingList
          today={todayKey}
          coming={coming}
          onDay={(date, key) => {
            setCursor(date);
            openDay(date, key);
          }}
        />
      </Sheet>
      <Sheet
        open={sheet === "undated"}
        title="Needs a date"
        note={`Pick a day for each. ${selected.long} is the day picked on the calendar.`}
        onClose={() => setSheet(null)}
      >
        <UndatedList titles={state.unscheduled} date={selectedDate} onPick={schedule} />
      </Sheet>
      <ImportDrawer
        open={sheet === "import"}
        today={todayKey}
        existing={state.calendarEvents}
        onAdd={(events) =>
          addMany(events, "Calendar file added", `${events.length} ${events.length === 1 ? "event" : "events"}`)
        }
        onClose={() => setSheet(null)}
      />

      <WeeklyReviewModal open={reviewOpen} onClose={() => setReviewOpen(false)} />

      {/* Last and always there, so the page-switch entrance is over before a window opens in it */}
      <div className="absolute left-0 top-0 z-30 !mt-0 w-full">
        <AnimatePresence>
          {quick && (
            <QuickAdd
              key={`${quick.date}-${quick.left}-${quick.top}`}
              at={quick}
              onClose={closeQuick}
              onAdd={(entry, durationMin) => addOn(quick.date, entry, durationMin)}
            />
          )}
        </AnimatePresence>
      </div>

      {printRun > 0 &&
        createPortal(
          <div className="dl-cal-print">
            <h1>
              {formatDayMonth(weekDates[0])} – {formatDayMonth(weekDates[6])}
              {hidden.length > 0 && ` · without ${hidden.join(", ")}`}
            </h1>
            {weekDates.map((date) => (
              <section key={date}>
                <h2>{describeDate(date).long}</h2>
                <ul>
                  {itemsOn(date).map((item) => (
                    <li key={item.key}>
                      {item.startMin === undefined ? "All day" : formatClock(item.startMin)} · {item.title}
                      {item.done && " (done)"}
                    </li>
                  ))}
                  {itemsOn(date).length === 0 && <li>Nothing planned</li>}
                </ul>
              </section>
            ))}
          </div>,
          document.body
        )}
    </div>
  );
}
