"use client";

import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowUpRight,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Plus,
  Sparkles,
} from "lucide-react";
import { eventMinutes, formatClock } from "@/lib/schedule";
import { usePlanner } from "@/lib/store";
import { useNow } from "@/lib/useNow";
import { dueIn, paidUpTo, tapMonth } from "@/lib/bills";
import { formatMoney } from "@/lib/money";
import { CalendarEvent, PlannerState, ToneKey } from "@/lib/types";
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
const WEEK_FIRST_HOUR = 6;
const WEEK_LAST_HOUR = 22;
const HOUR_PX = 46;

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
}: {
  item: CalItem;
  dragging: boolean;
  onStep: (item: CalItem, days: number) => void;
  onDragStart: (item: CalItem) => void;
  onDragEnd: () => void;
}) {
  const movable = item.source === "event";
  const color = `var(--dl-tone-${item.tone})`;
  return (
    <div
      data-item={item.key}
      {...(movable && moveKeys(item, onStep))}
      draggable={movable}
      onDragStart={(e) => {
        e.stopPropagation();
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", item.title);
        onDragStart(item);
      }}
      onDragEnd={onDragEnd}
      title={`${item.startMin !== undefined ? `${formatClock(item.startMin)} ` : ""}${item.title}`}
      className={`flex w-full min-w-0 items-center gap-1 rounded-md border px-1.5 text-[10.5px] font-semibold leading-[16px] transition-opacity ${
        movable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
      } ${dragging ? "opacity-40" : item.done ? "opacity-65" : ""}`}
      style={{
        background: `var(--dl-soft-${item.tone})`,
        borderColor: `color-mix(in srgb, ${color} 22%, transparent)`,
        color,
      }}
    >
      {item.tickable && (
        <span
          aria-hidden="true"
          className="flex h-[11px] w-[11px] shrink-0 items-center justify-center rounded-[3px] border-[1.5px] border-current"
          style={{ background: item.done ? color : "var(--dl-surface)" }}
        >
          {item.done && <Check className="h-2 w-2 text-[var(--dl-surface)]" strokeWidth={4} />}
        </span>
      )}
      <span className={`truncate ${item.done ? "line-through" : ""}`}>
        {item.startMin !== undefined && `${formatClock(item.startMin)} `}
        {item.title}
      </span>
    </div>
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
  const monthCells = useMemo(() => {
    const start = weekStart(`${shownMonth}-01`);
    return Array.from({ length: 42 }, (_, i) => addDays(start, i));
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

  const focusAddInput = (date: string) => {
    setSelectedDate(date);
    document.getElementById("cal-add-input")?.focus();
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
    <div className="space-y-5 max-w-[1040px] mx-auto anim-in">
      <header className="space-y-4">
        <div>
          <div className="dl-eyebrow">CALENDAR</div>
          <h1 className="dl-font-display text-[44px] sm:text-[52px] leading-[1.02] tracking-[-0.02em] text-[var(--dl-ink)] mt-1">
            Every date, one place.
          </h1>
          <p className="mt-2 max-w-[560px] text-[14px] text-[var(--dl-ink-2)]">
            Your events, tasks, today&apos;s plan, trips, birthdays and bills on one calendar.
            Drag things between days, or click anywhere to add.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-full border border-[var(--dl-line)] bg-[var(--dl-surface)] p-1">
            {(["month", "week"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                    // Open the week that holds the picked day, if it is in the month on screen
                    if (m === "week" && monthKey(selectedDate) === shownMonth) setCursor(selectedDate);
                    setViewMode(m);
                  }}
                className={`relative rounded-full px-4 py-1.5 text-[12.5px] font-semibold capitalize transition-colors cursor-pointer ${
                  viewMode === m
                    ? "text-[var(--dl-bg)]"
                    : "text-[var(--dl-ink-2)] hover:text-[var(--dl-ink)]"
                }`}
              >
                {viewMode === m && (
                  <motion.span
                    layoutId="dl-cal-mode"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-full bg-[var(--dl-ink)]"
                  />
                )}
                <span className="relative">{m}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedDate(todayKey);
              setCursor(todayKey);
            }}
            className="dl-btn-ghost rounded-full px-4 py-2 text-[12.5px] font-semibold cursor-pointer"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setReviewOpen(true)}
            className="dl-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[12.5px] font-semibold cursor-pointer shadow-sm"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Weekly review
          </button>
        </div>
      </header>

      <section className="dl-card p-5 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              aria-label={`Previous ${viewMode}`}
              onClick={() =>
                setCursor(viewMode === "month" ? shiftMonth(cursor, -1) : addDays(cursor, -7))
              }
              className="dl-btn-ghost flex h-8 w-8 items-center justify-center rounded-full cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label={`Next ${viewMode}`}
              onClick={() =>
                setCursor(viewMode === "month" ? shiftMonth(cursor, 1) : addDays(cursor, 7))
              }
              className="dl-btn-ghost flex h-8 w-8 items-center justify-center rounded-full cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <h2 className="dl-font-display text-[26px] text-[var(--dl-ink)] ml-1">
              {viewMode === "month"
                ? `${formatMonth(cursor)} ${cursor.slice(0, 4)}`
                : `${formatDayMonth(weekDates[0])} – ${formatDayMonth(weekDates[6])}`}
            </h2>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((c) => {
              const active = activeCat === c.key;
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setActiveCat(active ? null : c.key)}
                  aria-pressed={active}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold transition-all cursor-pointer ${
                    active
                      ? "ring-2 ring-offset-1 ring-[var(--dl-primary)] ring-offset-[var(--dl-surface)]"
                      : activeCat
                      ? "opacity-55 hover:opacity-100"
                      : ""
                  }`}
                  style={{
                    background: `var(--dl-soft-${c.tone})`,
                    color: `var(--dl-tone-${c.tone})`,
                  }}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-current" />
                  {c.key}
                  <span className="opacity-70">{countFor(c.key)}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Draggable unscheduled tray */}
        <div className="mt-4 rounded-2xl border border-dashed border-[var(--dl-line-2)] bg-[var(--dl-surface-2)]/60 p-3.5">
          <div className="text-[11.5px] text-[var(--dl-ink-2)] mb-2.5">
            📦 To schedule · drag onto a day, or tap to add to {selected.long}
          </div>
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
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--dl-line)] bg-[var(--dl-surface)] px-3 py-1 text-[12px] font-medium text-[var(--dl-ink)] hover:border-[var(--dl-primary)] hover:shadow-xs transition-all cursor-grab active:cursor-grabbing"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--dl-primary)]" />
                {item}
              </button>
            ))}
          </div>
        </div>

        {viewMode === "month" ? (
          <>
            <div className="mt-5 grid grid-cols-7 gap-1.5 text-center text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[var(--dl-ink-3)] mb-2">
              {["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {monthCells.map((date) => {
                const { day, long, dayMonth } = describeDate(date);
                const inMonth = monthKey(date) === shownMonth;
                const isToday = date === todayKey;
                const isSel = date === selectedDate;
                const isWeekend = [0, 6].includes(fromKey(date).getDay());
                const items = itemsOn(date);
                return (
                  <div
                    key={date}
                    role="button"
                    tabIndex={0}
                    data-date={date}
                    aria-pressed={isSel}
                    aria-label={`${long}, ${items.length} ${items.length === 1 ? "item" : "items"}`}
                    onClick={() => setSelectedDate(date)}
                    onDoubleClick={() => focusAddInput(date)}
                    onKeyDown={(e) => {
                      if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                        e.preventDefault();
                        setSelectedDate(date);
                      }
                    }}
                    {...dropZone(date)}
                    className={`group relative min-w-0 min-h-[82px] sm:min-h-[108px] rounded-[14px] border p-1 sm:p-1.5 flex flex-col gap-0.5 transition-[border-color,background-color,box-shadow,scale,opacity] duration-150 cursor-pointer select-none ${
                      dropTarget === date
                        ? "border-dashed border-[var(--dl-primary)] bg-[var(--dl-primary-soft)] scale-[1.02]"
                        : `${
                            isToday
                              ? "bg-[var(--dl-primary-soft)]/55"
                              : isWeekend && inMonth
                              ? "bg-[var(--dl-surface-2)]"
                              : "bg-[var(--dl-surface)]"
                          } ${
                            isSel
                              ? "border-[var(--dl-primary)] ring-1 ring-[var(--dl-primary)]"
                              : "border-[var(--dl-line)] hover:border-[var(--dl-primary)]/55 hover:bg-[var(--dl-primary-soft)]/35"
                          }`
                    } ${inMonth || isSel || dropTarget === date ? "" : "opacity-50 hover:opacity-90"}`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span
                        className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-[12.5px] font-bold ${
                          isToday
                            ? "bg-[var(--dl-primary)] text-white"
                            : isSel
                            ? "text-[var(--dl-primary)]"
                            : "text-[var(--dl-ink)]"
                        }`}
                      >
                        {day}
                      </span>
                      <button
                        type="button"
                        aria-label={`Add to ${dayMonth}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          focusAddInput(date);
                        }}
                        className="hidden sm:flex h-5 w-5 items-center justify-center rounded-full bg-[var(--dl-primary-soft)] text-[var(--dl-primary)] opacity-0 transition-opacity cursor-pointer group-hover:opacity-100 focus-visible:opacity-100 hover:bg-[var(--dl-primary)] hover:text-white"
                      >
                        <Plus className="h-3 w-3" strokeWidth={2.5} />
                      </button>
                    </div>
                    <div className="space-y-[3px] w-full min-w-0">
                      {(expandedDate === date ? items : items.slice(0, MAX_PILLS)).map((item) => (
                        <ItemPill key={item.key} {...pillProps(item)} />
                      ))}
                      {items.length > MAX_PILLS && (
                        <button
                          type="button"
                          aria-expanded={expandedDate === date}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedDate(date);
                            setExpandedDate(expandedDate === date ? null : date);
                          }}
                          onDoubleClick={(e) => e.stopPropagation()}
                          className="block pl-1 text-[10px] leading-[13px] font-semibold text-[var(--dl-ink-3)] hover:text-[var(--dl-primary)] cursor-pointer"
                        >
                          {expandedDate === date
                            ? "Show less"
                            : `+${items.length - MAX_PILLS} more`}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="mt-3.5 text-[11.5px] text-[var(--dl-ink-3)]">
              Drag your events to another day · double-click a day, or its +, to add
            </p>
          </>
        ) : (
          /* Week view: all-day row on top, timed items on an hour grid */
          <div className="dl-hscroll mt-5 overflow-x-auto">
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
                    className={`mb-1.5 flex flex-col items-center gap-1 rounded-xl py-1.5 transition-colors cursor-pointer ${
                      isToday ? "bg-[var(--dl-primary-soft)]" : "hover:bg-[var(--dl-surface-2)]"
                    } ${isSel ? "ring-1 ring-inset ring-[var(--dl-primary)]" : ""}`}
                  >
                    <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--dl-ink-3)]">
                      {weekday.slice(0, 3)}
                    </span>
                    <span
                      className={`flex h-7 w-7 items-center justify-center rounded-full text-[13px] font-bold ${
                        isToday ? "bg-[var(--dl-primary)] text-white" : "text-[var(--dl-ink)]"
                      }`}
                    >
                      {day}
                    </span>
                  </button>
                );
              })}

              <div className="pt-1.5 text-[9.5px] font-semibold uppercase tracking-wide text-[var(--dl-ink-3)]">
                ALL DAY
              </div>
              {weekDates.map((date) => (
                <div
                  key={date}
                  {...dropZone(date)}
                  className={`min-w-0 min-h-[54px] space-y-1 rounded-xl p-1 transition-colors ${
                    dropTarget === date
                      ? "bg-[var(--dl-primary-soft)] ring-1 ring-inset ring-[var(--dl-primary)]"
                      : date === todayKey
                      ? "bg-[var(--dl-primary-soft)]/50"
                      : "bg-[var(--dl-surface-2)]"
                  }`}
                >
                  {itemsOn(date)
                    .filter((i) => i.startMin === undefined)
                    .map((item) => (
                      <ItemPill key={item.key} {...pillProps(item)} />
                    ))}
                </div>
              ))}

              <div className="relative mt-3" style={{ height: weekHeight }}>
                {Array.from({ length: lastHour - firstHour }, (_, i) => (
                  <span
                    key={i}
                    className="absolute right-2 -translate-y-1/2 text-[10.5px] tabular-nums text-[var(--dl-ink-3)]"
                    style={{ top: i * HOUR_PX }}
                  >
                    {pad(i + firstHour)}:00
                  </span>
                ))}
              </div>
              {weekDates.map((date) => (
                <div
                  key={date}
                  {...dropZone(date)}
                  className={`relative mt-3 min-w-0 transition-colors ${
                    dropTarget === date
                      ? "bg-[var(--dl-primary-soft)]/70"
                      : date === todayKey
                      ? "bg-[var(--dl-primary-soft)]/30"
                      : ""
                  }`}
                  style={{
                    height: weekHeight,
                    backgroundImage: `repeating-linear-gradient(to bottom, var(--dl-line) 0 1px, transparent 1px ${HOUR_PX}px)`,
                  }}
                >
                  {layoutLanes(itemsOn(date)).map(({ item, start, lane, lanes }) => {
                    const top = Math.max(0, weekTop(start));
                    const bottom = Math.min(weekHeight, weekTop(start + item.durationMin));
                    if (bottom <= top) return null;
                    const movable = item.source === "event";
                    return (
                      <div
                        key={item.key}
                        data-item={item.key}
                        {...(movable && moveKeys(item, stepItem))}
                        draggable={movable}
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", item.title);
                          setDragItem({ type: "event", item });
                        }}
                        onDragEnd={endDrag}
                        title={`${formatClock(start)} ${item.title}`}
                        className={`absolute overflow-hidden rounded-lg border-l-[3px] px-1.5 py-0.5 text-[10px] font-semibold leading-[14px] ${
                          movable ? "cursor-grab active:cursor-grabbing" : ""
                        } ${item.done ? "opacity-65" : ""}`}
                        style={{
                          left: `calc(${(lane / lanes) * 100}% + 2px)`,
                          width: `calc(${100 / lanes}% - 4px)`,
                          top: top + 1,
                          height: bottom - top - 2,
                          background: `var(--dl-soft-${item.tone})`,
                          borderColor: `var(--dl-tone-${item.tone})`,
                          color: `var(--dl-tone-${item.tone})`,
                        }}
                      >
                        <div className="truncate">{item.title}</div>
                        <div className="font-medium opacity-80">{formatClock(start)}</div>
                      </div>
                    );
                  })}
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
      </section>

      {/* Lower Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div data-rows className="dl-card p-5 md:p-6 lg:col-span-6 space-y-5">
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
          <form onSubmit={handleAdd} className="dl-card p-5 md:p-6 space-y-4">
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
                {["All day", "09:00", "10:00", "12:00", "14:00", "16:00", "18:00", "20:00"].map(
                  (tm) => (
                    <option key={tm} value={tm}>
                      {tm}
                    </option>
                  )
                )}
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

          <div className="dl-card p-5 md:p-6">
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

      <WeeklyReviewModal open={reviewOpen} onClose={() => setReviewOpen(false)} />
    </div>
  );
}
