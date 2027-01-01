"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useIsPresent } from "framer-motion";
import {
  ArrowUpRight,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Ellipsis,
  MapPin,
  Plus,
  Sparkles,
  SquareCheck,
  X,
} from "lucide-react";
import { eventMinutes, formatClock } from "@/lib/schedule";
import { usePlanner } from "@/lib/store";
import { useNow } from "@/lib/useNow";
import { dueIn, paidUpTo, tapMonth } from "@/lib/bills";
import { formatMoney } from "@/lib/money";
import { CalendarEvent, PlannerState, ToneKey } from "@/lib/types";
import { eventLength } from "@/lib/items";
import { useDialog } from "@/components/shell/useDialog";
import { WeeklyReviewModal } from "@/components/shell/WeeklyReviewModal";
import { announce } from "@/components/shared/announce";
import { DeleteButton } from "@/components/shared/DeleteButton";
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
  fromKey,
  monthKey,
  weekdayIndex,
  weekKeys,
  weekStart,
} from "@/lib/dates";
import { useFollowToday } from "./useFollowToday";

type Category = CalendarEvent["category"];

const CATEGORIES: { key: Category; tone: ToneKey }[] = [
  { key: "Work", tone: "blue" },
  { key: "Me", tone: "violet" },
  { key: "Family", tone: "pink" },
  { key: "Health", tone: "green" },
  { key: "Money", tone: "sun" },
  { key: "Trips", tone: "coral" },
];

const MAX_PILLS = 3;
// Calendar events carry a start time but no length, so count each timed one as an hour

// Week view hour grid, which grows for a week with something earlier or later
const WEEK_FIRST_HOUR = 7;
const WEEK_LAST_HOUR = 23;
const HOUR_PX = 46;

/** What the add forms offer: every quarter hour from 06:00 to 23:00. */
const TIMES = Array.from({ length: 69 }, (_, i) => formatClock(6 * 60 + i * 15));
/** Keeps a time from outside that range (a slot on a grown grid) choosable. */
const timeChoices = (time: string) =>
  ["All day", ...(time === "All day" || TIMES.includes(time) ? TIMES : [...TIMES, time].sort())];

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
function describeDate(dateStr: string) {
  const day = fromKey(dateStr).getDate();
  const weekday = formatWeekday(dateStr);
  const month = formatMonth(dateStr);
  return { day, weekday, dayMonth: `${day} ${month}`, long: `${weekday} ${day} ${month}` };
}

const shiftMonth = (key: string, by: number) => {
  const first = `${monthKey(key)}-01`;
  return `${monthKey(addDays(first, by > 0 ? daysInMonth(first) : -1))}-01`;
};

/** One shape for everything a date can hold: calendar events, today's tasks and today's blocks. */
interface CalItem {
  key: string;
  id: string;
  /** "record" = from a past day, "marker" = worked out from a bill or birthday */
  source: "event" | "task" | "block" | "record" | "marker";
  title: string;
  category: Category;
  tone: ToneKey;
  startMin?: number; // undefined = all day
  durationMin: number;
  tickable: boolean; // bills and tasks get a checkbox
  done: boolean;
  meta: string;
  location?: string;
  link?: string;
  billId?: string;
}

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
  { calendarEvents, tasks, laterTasks, blocks, bills, birthdays, days }: PlannerState,
  todayKey: string,
  months: string[]
) {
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
  for (const b of blocks) {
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
    for (const b of record.blocks) {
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

/** Lets the arrow keys move an event: a day sideways, a week up or down. */
function moveKeys(item: CalItem, onStep: (item: CalItem, days: number) => void) {
  return {
    role: "button",
    tabIndex: 0,
    "aria-label": `${item.startMin !== undefined ? `${formatClock(item.startMin)} ` : ""}${item.title}. Arrow keys move it to another day`,
    onKeyDown: (e: React.KeyboardEvent) => {
      const days = ARROW_DAYS[e.key];
      if (!days) return;
      e.preventDefault();
      e.stopPropagation();
      onStep(item, days);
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
}: {
  item: CalItem;
  dragging: boolean;
  onStep: (item: CalItem, days: number) => void;
  onDragStart: (item: CalItem) => void;
  onDragEnd: () => void;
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
          {...(movable && moveKeys(item, onStep))}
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
      {...(movable && moveKeys(item, onStep))}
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
        className="dl-cal-glass h-11 gap-1.5 px-3.5"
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
const POPOVER_HEIGHT = 306;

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
  onAdd: (title: string, category: Category, kind: "event" | "task", time?: string, durationMin?: number) => void;
}) {
  const present = useIsPresent();
  const ref = useDialog<HTMLFormElement>(present, onClose);
  const [kind, setKind] = useState<"event" | "task">("event");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<Category>("Me");
  const [time, setTime] = useState(at.time);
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
        onAdd(title.trim(), category, kind, time === "All day" ? undefined : time, at.durationMin);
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
      {until !== null && <p className="text-[11.5px] text-[var(--dl-ink-3)]">Until {formatClock(until)}</p>}
    </motion.form>
  );
}

/** Tap alternative to dragging: a button that opens a date field. */
function MoveDate({ item, date, onMove }: { item: CalItem; date: string; onMove: (item: CalItem, date: string) => void }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button
        type="button"
        aria-label={`Move ${item.title} to another day`}
        title="Move to another day"
        onClick={() => setOpen(true)}
        className="shrink-0 cursor-pointer rounded-md p-1 text-[var(--dl-ink-3)] hover:text-[var(--dl-primary)]"
      >
        <CalendarDays className="h-3.5 w-3.5" />
      </button>
    );
  }
  return (
    <form
      className="flex shrink-0 items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        const to = new FormData(e.currentTarget).get("to");
        setOpen(false);
        if (typeof to === "string" && to && to !== date) onMove(item, to);
      }}
      onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
    >
      <input
        type="date"
        name="to"
        autoFocus
        required
        aria-label={`New date for ${item.title}`}
        defaultValue={date}
        className="dl-input h-8 w-[140px] text-[12px]"
      />
      <button type="submit" className="dl-btn dl-btn-primary h-8 cursor-pointer px-2.5 text-[12px]">
        Move
      </button>
    </form>
  );
}

const dayTitle = () => document.getElementById("cal-day");

type DragItem = { type: "event"; item: CalItem } | { type: "unscheduled"; title: string };

export function CalendarView() {
  const {
    state,
    saveItem,
    scheduleUnscheduled,
    addCalendarEvent,
    moveCalendarEvent,
    deleteCalendarEvent,
    toggleCalendarEvent,
    toggleTask,
    deleteTask,
    payBill,
    setActiveView,
    showToast,
    setEditing,
    todayKey,
  } = usePlanner();
  const now = useNow(60 * 1000);
  const [viewMode, setViewMode] = useState<"month" | "week">("month");
  const [activeCat, setActiveCat] = useState<Category | null>(null);
  const [selectedDate, setSelectedDate] = useFollowToday(todayKey);
  // Which month (or week) is on screen
  const [cursor, setCursor] = useFollowToday(todayKey);
  const [addKind, setAddKind] = useState<"event" | "task">("event");
  const [addTitle, setAddTitle] = useState("");
  const [addCategory, setAddCategory] = useState<Category>("Me");
  const [addTime, setAddTime] = useState("All day");
  const [dragItem, setDragItem] = useState<DragItem | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [expandedDate, setExpandedDate] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);

  const shownMonth = monthKey(cursor);
  // As many weeks as the month touches: four, five or six
  const monthCells = useMemo(() => {
    const first = `${shownMonth}-01`;
    const start = weekStart(first);
    const length = Math.ceil((weekdayIndex(first) + daysInMonth(first)) / 7) * 7;
    return Array.from({ length }, (_, i) => addDays(start, i));
  }, [shownMonth]);
  const weekDates = weekKeys(cursor);

  // `now` moves every minute, so only rebuild when the planner data changes
  const itemsByDate = useMemo(
    () =>
      buildItems(state, todayKey, [
        ...new Set(
          [...monthCells, ...weekKeys(cursor), todayKey, shiftMonth(todayKey, 1)].map(monthKey)
        ),
      ]),
    [state, todayKey, monthCells, cursor]
  );
  const itemsOn = (date: string) =>
    (itemsByDate.get(date) ?? []).filter((i) => !activeCat || i.category === activeCat);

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
  const comingUp = [...itemsByDate]
    .filter(([date]) => date > todayKey)
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([date, items]) => items.map((item) => ({ date, item })))
    .slice(0, 8);

  const isTodaySelected = selectedDate === todayKey;
  const selected = describeDate(selectedDate);
  const addTarget = isTodaySelected ? "today" : selected.long;
  const selectedItems = itemsOn(selectedDate);
  const agenda = selectedItems.filter((i) => !i.tickable);
  const todos = selectedItems.filter((i) => i.tickable);
  const deletable = (item: CalItem) =>
    item.source === "task" ||
    (item.source === "event" && state.calendarEvents.some((e) => e.id === item.id && canDeleteEvent(e)));
  const deleteItem = (item: CalItem) => (item.source === "task" ? deleteTask(item.id) : deleteCalendarEvent(item.id));
  /** The title opens the form for the things that can be deleted here, which are the user's own. */
  const titleOf = (item: CalItem) =>
    deletable(item) ? (
      <button
        type="button"
        aria-label={`Edit: ${item.title}`}
        title="Edit"
        onClick={() => setEditing({ kind: item.source === "task" ? "task" : "event", id: item.id })}
        className="cursor-pointer text-left hover:text-[var(--dl-primary)] hover:underline"
      >
        {item.title}
      </button>
    ) : (
      item.title
    );
  const bookedHours = selectedItems.reduce((sum, i) => sum + i.durationMin, 0) / 60;
  const bookedLabel = `${bookedHours.toFixed(1).replace(/\.0$/, "")}h booked`;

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
  const periodKey = viewMode === "month" ? shownMonth : weekDates[0];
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

  const moveTo = (item: CalItem, date: string) => {
    moveCalendarEvent(item.id, date);
    announce(`${item.title} moved to ${describeDate(date).long}`);
  };

  const stepItem = (item: CalItem, days: number) => {
    const from = [...itemsByDate].find(([, items]) => items.some((i) => i.key === item.key))?.[0];
    if (!from) return;
    const to = addDays(from, days);
    refocus.current = { key: item.key, old: document.activeElement };
    // Follow the event when it leaves the month or week on screen
    if (viewMode === "month" ? monthKey(to) !== shownMonth : !weekDates.includes(to)) setCursor(to);
    setSelectedDate(to);
    setExpandedDate(to);
    moveTo(item, to);
  };

  const dropOn = (date: string) => {
    if (dragItem?.type === "unscheduled") {
      scheduleUnscheduled(dragItem.title, date);
      announce(`${dragItem.title} scheduled on ${describeDate(date).long}`);
    } else if (dragItem && !itemsByDate.get(date)?.some((i) => i.key === dragItem.item.key)) {
      moveCalendarEvent(dragItem.item.id, date);
      showToast({
        title: "Event moved",
        subtitle: `${dragItem.item.title} → ${describeDate(date).long}`,
        tone: dragItem.item.tone,
        icon: "check",
      });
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
  });

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!addTitle.trim()) return;
    addCalendarEvent(
      addTitle.trim(),
      selectedDate,
      addCategory,
      addKind,
      addTime === "All day" ? undefined : addTime
    );
    setAddTitle("");
  };

  return (
    <div ref={root} className="relative space-y-5 max-w-[1040px] mx-auto anim-in">
      <header className="dl-cal-hero relative z-20 flex flex-col justify-between gap-4 rounded-[28px] px-5 py-6 text-white sm:min-h-[230px] sm:flex-row sm:flex-wrap sm:items-start sm:px-8 sm:py-8">
        <div key={periodKey} className="dl-cal-title-in">
          <h1 className="dl-font-display text-[48px] leading-none tracking-[-0.02em] sm:text-[68px]">
            {viewMode === "month" ? (
              <>
                {formatMonth(cursor)}{" "}
                <span className="text-[30px] sm:text-[38px]">{cursor.slice(0, 4)}</span>
              </>
            ) : (
              `${formatDayMonth(weekDates[0])} – ${formatDayMonth(weekDates[6])}`
            )}
          </h1>
          <p className="mt-3 text-[15px] font-medium sm:text-[16px]">
            {next ? `${next.item.title}, ${whenLabel(todayKey, next.date, next.item.startMin)}` : "Nothing coming up"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="dl-cal-glass h-11 p-1">
            {(["month", "week"] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={viewMode === m}
                onClick={() => {
                    if (m === "week") showPickedWeek();
                    setViewMode(m);
                  }}
                className={`relative h-9 cursor-pointer rounded-full px-3.5 text-[13px] font-semibold capitalize transition-colors sm:px-4 ${
                  viewMode === m ? "text-[#0e1530]" : "text-white"
                }`}
              >
                {viewMode === m && (
                  <motion.span
                    layoutId="dl-cal-mode"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-full"
                    style={{ background: "#fff" }}
                  />
                )}
                <span className="relative">{m}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-label={`Previous ${viewMode}`}
            onClick={() => setCursor(viewMode === "month" ? shiftMonth(cursor, -1) : addDays(cursor, -7))}
            className="dl-cal-glass h-11 w-11"
          >
            <ChevronLeft className="h-[18px] w-[18px]" />
          </button>
          <button
            type="button"
            aria-label={`Next ${viewMode}`}
            onClick={() => setCursor(viewMode === "month" ? shiftMonth(cursor, 1) : addDays(cursor, 7))}
            className="dl-cal-glass h-11 w-11"
          >
            <ChevronRight className="h-[18px] w-[18px]" />
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedDate(todayKey);
              setCursor(todayKey);
            }}
            className="dl-cal-glass h-11 px-4"
          >
            Today
          </button>
          <MoreMenu
            items={[
              { label: "Weekly review", onSelect: () => setReviewOpen(true) },
              {
                label: "Print this week",
                onSelect: () => {
                  showPickedWeek();
                  setPrintRun((n) => n + 1);
                },
              },
            ]}
          />
        </div>
      </header>

      <section className="dl-card !rounded-[28px] px-2 py-4 sm:px-4">
        {viewMode === "month" ? (
          <div key={shownMonth} className="dl-cal-grid-in">
            <div aria-hidden="true" className="grid grid-cols-7 pb-2 pt-1 text-[13px] font-medium text-[var(--dl-ink-2)]">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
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
                    onClick={() => setSelectedDate(date)}
                    onDoubleClick={(e) => openQuickAt(date, e.currentTarget)}
                    onKeyDown={(e) => {
                      if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                        e.preventDefault();
                        setSelectedDate(date);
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
                        style={isToday ? { background: "#3451e8" } : undefined}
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
                        onDoubleClick={(e) => e.stopPropagation()}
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
                          onDoubleClick={(e) => e.stopPropagation()}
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
          <div key={weekDates[0]} className="dl-cal-grid-in dl-hscroll overflow-x-auto">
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
                    onClick={() => setSelectedDate(date)}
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
                      style={isToday ? { background: "#3451e8" } : undefined}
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
                    return (
                      <div
                        key={item.key}
                        data-item={item.key}
                        {...(movable && moveKeys(item, stepItem))}
                        draggable={movable && !resizing}
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", item.title);
                          setDragItem({ type: "event", item });
                        }}
                        onDragEnd={endDrag}
                        title={`${formatClock(start)} ${item.title}`}
                        className={`dl-cal-ev absolute overflow-hidden rounded-xl px-2 text-[12px] text-white ${
                          bottom - top < 38 ? "py-px leading-[14px]" : "py-1 leading-[15px]"
                        } ${
                          movable ? "cursor-grab active:cursor-grabbing" : "cursor-default"
                        } ${item.done ? "opacity-60" : ""} ${resizing ? "z-10 shadow-lg" : ""}`}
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

        {/* The colours, which also narrow the calendar to one of them */}
        <div className="mt-2 border-t border-[var(--dl-line)] px-2 pt-3">
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((c) => {
              const active = activeCat === c.key;
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setActiveCat(active ? null : c.key)}
                  aria-pressed={active}
                  className={`inline-flex cursor-pointer items-center gap-2 rounded-full px-2.5 py-1.5 text-[13px] font-medium text-[var(--dl-ink)] transition-opacity ${
                    active
                      ? "bg-[var(--dl-surface-2)] ring-2 ring-[var(--dl-primary)]"
                      : activeCat
                      ? "opacity-50 hover:opacity-100"
                      : "hover:bg-[var(--dl-surface-2)]"
                  }`}
                >
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: `var(--dl-tone-${c.tone})` }} />
                  {c.key}
                  <span className="text-[var(--dl-ink-3)]">{countFor(c.key)}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 hidden px-2.5 text-[11.5px] text-[var(--dl-ink-3)] sm:block">
            {viewMode === "month"
              ? "Drag your events to another day · double-click a day, or its +, to add"
              : "Click or draw on the hours to add · pull an event's lower edge to change its length"}
          </p>
        </div>
      </section>

      {/* Draggable unscheduled tray */}
      <section className="dl-card !rounded-[28px] p-5">
        <h2 className="dl-label">Needs a date</h2>
        <p className="mb-3 mt-0.5 text-[12px] text-[var(--dl-ink-2)]">
          {state.unscheduled.length
            ? `Drag onto a day, or tap to add to ${selected.long}`
            : "Everything has a date."}
        </p>
        <div className="flex flex-wrap gap-2">
          {state.unscheduled.map((item) => (
            <button
              key={item}
              type="button"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", item);
                setDragItem({ type: "unscheduled", title: item });
              }}
              onDragEnd={endDrag}
              onClick={() => {
                scheduleUnscheduled(item, selectedDate);
                announce(`${item} scheduled on ${selected.long}`);
              }}
              className="inline-flex cursor-grab items-center gap-2 rounded-2xl bg-[var(--dl-surface-2)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--dl-ink)] transition-shadow hover:ring-1 hover:ring-[var(--dl-primary)] active:cursor-grabbing"
            >
              <span className="h-2 w-2 rounded-full bg-[var(--dl-primary)]" />
              {item}
            </button>
          ))}
        </div>
      </section>

      {/* Lower Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div data-rows className="dl-card !rounded-[28px] p-5 md:p-6 lg:col-span-6 space-y-5">
          <div>
            <h3 id="cal-day" tabIndex={-1} className="dl-label flex items-center gap-2 outline-none">
              <Clock className="h-4 w-4 text-[var(--dl-primary)]" />
              {isTodaySelected ? "Today" : selected.weekday}
            </h3>
            <p className="text-[12px] text-[var(--dl-ink-2)] mt-0.5">
              {selected.dayMonth} · {selectedItems.length}{" "}
              {selectedItems.length === 1 ? "thing" : "things"} · {bookedLabel}
              {activeCat && ` · ${activeCat} only`}
            </p>
          </div>

          {selectedItems.length === 0 && (
            <div className="rounded-2xl border border-dashed border-[var(--dl-line)] bg-[var(--dl-surface-2)]/50 p-6 text-center text-[13px] text-[var(--dl-ink-3)]">
              {activeCat
                ? `No ${activeCat} items on ${selected.long}.`
                : `Nothing scheduled yet for ${selected.long}. Add an event or task to fill it.`}
            </div>
          )}

          {agenda.length > 0 && (
            <div>
              <div className="flex items-center justify-between">
                <span className="dl-eyebrow">SCHEDULE</span>
                <span className="text-[11px] text-[var(--dl-ink-3)]">{agenda.length}</span>
              </div>
              <div className="mt-1 divide-y divide-[var(--dl-line)]">
                {agenda.map((item) => (
                  <div key={item.key} className="flex items-start gap-3 py-2.5">
                    <span className="w-11 shrink-0 pt-0.5 text-[11.5px] font-medium tabular-nums text-[var(--dl-ink-2)]">
                      {item.startMin === undefined ? "All day" : formatClock(item.startMin)}
                    </span>
                    <span
                      className="mt-0.5 h-9 w-[3px] rounded-full shrink-0"
                      style={{ background: `var(--dl-tone-${item.tone})` }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-semibold text-[var(--dl-ink)]">{titleOf(item)}</div>
                      <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-[var(--dl-ink-3)]">
                        {item.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3" />
                            {item.location} ·
                          </span>
                        )}
                        {item.link ? (
                          <button
                            type="button"
                            onClick={() => setActiveView("today")}
                            className="inline-flex items-center gap-0.5 font-medium text-[var(--dl-primary)] hover:underline cursor-pointer"
                          >
                            {item.link} <ArrowUpRight className="h-3 w-3" />
                          </button>
                        ) : (
                          item.meta.split(" · ").slice(1).join(" · ")
                        )}
                      </div>
                    </div>
                    {item.source === "event" && <MoveDate item={item} date={selectedDate} onMove={moveTo} />}
                    {deletable(item) && <DeleteButton small name={item.title} last={dayTitle} onDelete={() => deleteItem(item)} />}
                  </div>
                ))}
              </div>
            </div>
          )}

          {todos.length > 0 && (
            <div>
              <div className="flex items-center justify-between">
                <span className="dl-eyebrow">TO DO</span>
                <span className="text-[11px] text-[var(--dl-ink-3)]">
                  {todos.filter((t) => !t.done).length} left
                </span>
              </div>
              <div className="mt-1 divide-y divide-[var(--dl-line)]">
                {todos.map((item) => (
                  <div key={item.key} className="flex items-start gap-3 py-2.5 dl-row">
                    <span
                      className="h-9 w-[3px] shrink-0 rounded-full"
                      style={{ background: `var(--dl-tone-${item.tone})` }}
                    />
                    <button
                      type="button"
                      data-on={item.done}
                      aria-pressed={item.done}
                      aria-label={`Toggle ${item.title}`}
                      onClick={(e) => toggleItem(e, item)}
                      className="dl-check"
                    >
                      {item.done && <Check className="h-3 w-3" strokeWidth={3} />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-[13px] ${
                          item.done
                            ? "line-through text-[var(--dl-ink-3)]"
                            : "text-[var(--dl-ink)] font-medium"
                        }`}
                      >
                        {titleOf(item)}
                      </div>
                      {item.link ? (
                        <button
                          type="button"
                          onClick={() => setActiveView("today")}
                          className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[var(--dl-primary)] hover:underline cursor-pointer"
                        >
                          {item.link} <ArrowUpRight className="h-3 w-3" />
                        </button>
                      ) : (
                        <div className="text-[11px] text-[var(--dl-ink-3)]">{item.meta}</div>
                      )}
                    </div>
                    {item.source === "event" && <MoveDate item={item} date={selectedDate} onMove={moveTo} />}
                    {deletable(item) && <DeleteButton small name={item.title} last={dayTitle} onDelete={() => deleteItem(item)} />}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-5 lg:col-span-6">
          <form onSubmit={handleAdd} className="dl-card !rounded-[28px] p-5 md:p-6 space-y-4">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--dl-soft-violet)] text-[var(--dl-tone-violet)]">
                <CalendarPlus className="h-[18px] w-[18px]" />
              </span>
              <div>
                <h3 className="dl-label">Add to {addTarget}</h3>
                <p className="text-[12px] text-[var(--dl-ink-2)]">
                  Pick a day above · press N to add from anywhere
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 rounded-full bg-[var(--dl-surface-2)] p-1 border border-[var(--dl-line)]">
              {(["event", "task"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setAddKind(k)}
                  className={`relative rounded-full py-1.5 text-[12.5px] font-semibold capitalize cursor-pointer transition-colors ${
                    addKind === k ? "text-[var(--dl-ink)]" : "text-[var(--dl-ink-2)]"
                  }`}
                >
                  {addKind === k && (
                    <motion.span
                      layoutId="dl-cal-add-kind"
                      transition={{ type: "spring", stiffness: 400, damping: 30 }}
                      className="absolute inset-0 rounded-full bg-[var(--dl-raised)] shadow-sm"
                    />
                  )}
                  <span className="relative">{k}</span>
                </button>
              ))}
            </div>

            <input
              id="cal-add-input"
              type="text"
              aria-label={`New ${addKind} title`}
              placeholder={`Add to ${addTarget}…`}
              value={addTitle}
              onChange={(e) => setAddTitle(e.target.value)}
              className="dl-input"
            />

            <div className="grid grid-cols-1 min-[420px]:grid-cols-[minmax(0,1fr)_116px] gap-2.5">
              <select
                aria-label="Category"
                value={addCategory}
                onChange={(e) => setAddCategory(e.target.value as Category)}
                className="dl-input cursor-pointer"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.key}
                  </option>
                ))}
              </select>
              <select
                aria-label="Time"
                value={addTime}
                onChange={(e) => setAddTime(e.target.value)}
                className="dl-input cursor-pointer"
              >
                {timeChoices("All day").map((tm) => (
                  <option key={tm} value={tm}>
                    {tm}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={!addTitle.trim()}
              className="w-full h-11 rounded-full text-[13.5px] font-semibold text-white cursor-pointer transition-all hover:opacity-95 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
              style={{ background: "var(--dl-primary)" }}
            >
              + Add {addKind}
            </button>
          </form>

          <div className="dl-card !rounded-[28px] p-5 md:p-6">
            <h3 className="dl-label">Coming up</h3>
            <p className="text-[12px] text-[var(--dl-ink-2)] mb-4">
              The next eight, from every page
            </p>
            <div className="space-y-2.5">
              {comingUp.map(({ date, item }) => {
                const days = diffDays(todayKey, date);
                return (
                  <div key={item.key} className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-xl leading-none font-bold"
                        style={{
                          background: `var(--dl-soft-${item.tone})`,
                          color: `var(--dl-tone-${item.tone})`,
                        }}
                      >
                        <span className="text-[8.5px] uppercase">
                          {formatDayMonth(date).split(" ")[1]}
                        </span>
                        <span className="text-[14px]">{describeDate(date).day}</span>
                      </div>
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[var(--dl-ink)] truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-[var(--dl-ink-3)]">{item.meta}</div>
                      </div>
                    </div>
                    <span className="rounded-full bg-[var(--dl-surface-2)] px-2.5 py-1 text-[11px] font-semibold text-[var(--dl-ink-2)] shrink-0">
                      {days === 1 ? "Tomorrow" : `${days}d`}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="mt-5 pt-4 border-t border-[var(--dl-line)]">
              <div className="dl-eyebrow mb-3">{formatMonth(cursor).toUpperCase()} AT A GLANCE</div>
              <div className="grid grid-cols-3 gap-2.5">
                {[
                  { label: "Events", value: String(monthTotal), bg: "var(--dl-soft-blue)" },
                  { label: "Busiest", value: String(busiest[0] ? describeDate(busiest[0]).day : "–"), sub: `${busiest[1]} things`, bg: "var(--dl-soft-violet)" },
                  { label: "Free eves", value: String(freeEvenings), bg: "var(--dl-soft-green)" },
                ].map((st) => (
                  <div key={st.label} className="rounded-2xl p-3" style={{ background: st.bg }}>
                    <div className="text-[10.5px] font-medium text-[var(--dl-ink-2)]">{st.label}</div>
                    <div className="dl-font-display text-[26px] leading-tight text-[var(--dl-ink)]">
                      {st.value}
                    </div>
                    {st.sub && <div className="text-[10px] text-[var(--dl-ink-3)]">{st.sub}</div>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <button
        type="button"
        onClick={() => setReviewOpen(true)}
        className="flex w-full cursor-pointer items-center justify-between gap-4 rounded-[28px] bg-gradient-to-br from-[#4a63f0] to-[#5b36c4] p-6 text-left text-white transition-transform hover:-translate-y-0.5"
      >
        <span>
          <span className="block text-[13px] font-semibold">Weekly review</span>
          <span className="dl-font-display mt-1 block text-[26px] leading-tight">See how the week went</span>
        </span>
        <Sparkles className="h-5 w-5 shrink-0" />
      </button>

      <WeeklyReviewModal open={reviewOpen} onClose={() => setReviewOpen(false)} />

      {/* Last and always there, so the page-switch entrance is over before a window opens in it */}
      <div className="absolute left-0 top-0 z-30 !mt-0 w-full">
        <AnimatePresence>
          {quick && (
            <QuickAdd
              key={`${quick.date}-${quick.left}-${quick.top}`}
              at={quick}
              onClose={closeQuick}
              onAdd={(title, category, kind, time, durationMin) =>
                addCalendarEvent(title, quick.date, category, kind, time, durationMin)
              }
            />
          )}
        </AnimatePresence>
      </div>

      {printRun > 0 &&
        createPortal(
          <div className="dl-cal-print">
            <h1>
              {formatDayMonth(weekDates[0])} – {formatDayMonth(weekDates[6])}
              {activeCat && ` · ${activeCat} only`}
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
