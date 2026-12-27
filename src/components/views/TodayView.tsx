"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowUpRight,
  Bell,
  BookOpen,
  Cake,
  Calendar,
  CalendarRange,
  Maximize2,
  Check,
  ChevronDown,
  Droplets,
  Flame,
  Flower2,
  Footprints,
  GripHorizontal,
  ListChecks,
  Moon,
  Pause,
  Phone,
  Plane,
  Play,
  CalendarClock,
  Plus,
  ReceiptText,
  RotateCcw,
  Smile,
  Star,
  Timer,
  Wallet,
  Wind,
  Wrench,
} from "lucide-react";
import {
  DAY_END_MIN,
  DAY_START_MIN,
  coveredMinutes,
  formatClock,
  formatDuration,
  getDayStatus,
  todaysEvents,
} from "@/lib/schedule";
import { useLocalFile } from "@/components/books/useLocalFile";
import { TONE_HEX } from "@/lib/seed";
import { WEEKDAY_SHORT, addDays, formatDayMonth, formatWeekday, fromKey, weekKeys, weekdayIndex } from "@/lib/dates";
import { recordFor, turnsLabel, weekRecords } from "@/lib/day";
import { billDue } from "./billDue";
import { formatTimeHHMM, usePlanner } from "@/lib/store";
import { useNow } from "@/lib/useNow";
import { formatMoney } from "@/lib/money";
import {
  BillItem,
  BirthdayItem,
  ContactBubble,
  PlantItem,
  ScheduleBlock,
  SharedListItem,
  ToneKey,
  TripItem,
  ViewId,
} from "@/lib/types";
import { HeroScene } from "./HeroScene";
import { triggerBurst } from "@/components/shared/ConfettiBurst";
import { announce } from "@/components/shared/announce";
import { DeleteButton } from "@/components/shared/DeleteButton";

const MOOD_TIPS = [
  "Rough days happen. Pick one tiny thing and rest.",
  "Low is okay. A short walk, then the easiest task.",
  "Steady ground. Keep momentum on your top task.",
  "Good energy. Great time for your deep work block.",
  "Bottle this feeling. Ride it into your hardest task.",
];
const MOOD_COLORS = ["#e5486a", "#f08c4a", "#ffc53d", "#3451e8", "#0e9f6e"];

// The timeline and busy-hours chart both span 06:00–24:00
const TRACK_HOURS = 18;
const TRACK_MIN = TRACK_HOURS * 60;
const SNAP_MIN = 15;
const DRAG_THRESHOLD_PX = 5;
// Touch: a swipe scrolls, a short still press picks the block up
const HOLD_MS = 250;
const HOLD_TOLERANCE_PX = 8;

// Timeline geometry, in pixels
const HOUR_PX = 110;
const LANE_TOP = 30;
const BLOCK_H = 66;
const LANE_GAP = 8;
// Narrow blocks still need to be readable and tappable
const MIN_BLOCK_PX = 74;
const MIN_BLOCK_MIN = 45;

// The timeline's own, richer version of each tone
const DAY_GRADIENT: Record<ToneKey, string> = {
  blue: "linear-gradient(150deg, #4f6bff 0%, #2f45d6 100%)",
  violet: "linear-gradient(150deg, #9a7dff 0%, #6a4ae8 100%)",
  coral: "linear-gradient(150deg, #ff8fa6 0%, #e5486a 100%)",
  green: "linear-gradient(150deg, #2fd39a 0%, #0e9f6e 100%)",
  sky: "linear-gradient(150deg, #5ec8ff 0%, #1d8fe1 100%)",
  sun: "linear-gradient(150deg, #ffd25e 0%, #f5a700 100%)",
  pink: "linear-gradient(150deg, #ff9ccf 0%, #e0559b 100%)",
  ink: "linear-gradient(150deg, #3a4370 0%, #0e1530 100%)",
};

/**
 * The latest a block may start when it is moved here: it ends with the track,
 * and 22:00 is the latest start the planner stores. One that is already later
 * keeps its place, so a move to the right never takes it back.
 */
const latestStart = (b: ScheduleBlock) =>
  Math.max(b.startMin, Math.min(22 * 60, Math.floor((DAY_START_MIN + TRACK_MIN - b.durationMin) / SNAP_MIN) * SNAP_MIN));

interface DragPreview {
  id: string;
  startX: number; // pointer x relative to the track, so scrolling mid-drag stays accurate
  origStart: number;
  previewStart: number;
  moved: boolean;
  lifted: boolean; // picked up by press and hold
}

/**
 * The dragged block follows the pointer through a direct DOM transform (no React
 * render per pixel). Local state only changes when the snapped 15-minute slot
 * changes, and the planner store is written once, on drop.
 */
export function DayTimeline({
  blocks,
  events,
  nowMin,
  nowLabel,
  currentId,
  onMove,
  onOpen,
  onOpenEvent,
}: {
  blocks: ScheduleBlock[];
  /** From the Calendar: shown in their place, but not moved here. */
  events: ScheduleBlock[];
  nowMin: number;
  nowLabel: string;
  currentId?: string;
  onMove: (id: string, startMin: number) => void;
  onOpen: (id: string) => void;
  onOpenEvent: () => void;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ preview: DragPreview; el: HTMLElement } | null>(null);
  const [dragPreview, setDragPreview] = useState<DragPreview | null>(null);
  // A finger that is down but has not yet picked anything up
  const holdRef = useRef<{ id: string; x: number; y: number; timer: number } | null>(null);

  const cancelHold = () => {
    if (!holdRef.current) return;
    window.clearTimeout(holdRef.current.timer);
    holdRef.current = null;
  };

  // Once a block is picked up the page must stop scrolling under the finger.
  // React's touch listeners are passive, so this one is added by hand.
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const stopScroll = (e: TouchEvent) => {
      if (dragRef.current?.preview.lifted && e.cancelable) e.preventDefault();
    };
    track.addEventListener("touchmove", stopScroll, { passive: false });
    return () => {
      track.removeEventListener("touchmove", stopScroll);
      if (holdRef.current) window.clearTimeout(holdRef.current.timer);
    };
  }, []);

  // Keep now in view, from the first paint and as the minutes pass, until the
  // visitor takes the timeline over themselves
  const handled = useRef(false);
  const takeOver = () => {
    handled.current = true;
  };
  useEffect(() => {
    const scroller = scrollerRef.current;
    const track = trackRef.current;
    if (!scroller || !track || handled.current) return;
    // The clock itself: during hydration `nowMin` is still the server's placeholder
    const d = new Date();
    const min = d.getHours() * 60 + d.getMinutes() - DAY_START_MIN;
    scroller.scrollLeft = (min / TRACK_MIN) * track.offsetWidth - scroller.clientWidth / 3;
  }, [nowMin]);

  const pct = (min: number) => `${(min / TRACK_MIN) * 100}%`;

  const startDrag = (target: HTMLElement, pointerId: number, clientX: number, b: ScheduleBlock, lifted: boolean) => {
    const track = trackRef.current;
    const el = target.parentElement;
    if (dragRef.current || !track || !el) return;
    dragRef.current = {
      el,
      preview: {
        id: b.id,
        startX: clientX - track.getBoundingClientRect().left,
        origStart: b.startMin,
        previewStart: b.startMin,
        moved: false,
        lifted,
      },
    };
    target.setPointerCapture(pointerId);
    if (lifted) setDragPreview(dragRef.current.preview);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>, b: ScheduleBlock) => {
    if (e.button !== 0 || dragRef.current) return;
    if (e.pointerType === "mouse") {
      startDrag(e.currentTarget, e.pointerId, e.clientX, b, false);
      return;
    }
    cancelHold();
    const { currentTarget: target, pointerId, clientX, clientY } = e;
    holdRef.current = {
      id: b.id,
      x: clientX,
      y: clientY,
      timer: window.setTimeout(() => {
        holdRef.current = null;
        startDrag(target, pointerId, clientX, b, true);
      }, HOLD_MS),
    };
  };

  const onPointerUp = (b: ScheduleBlock) => {
    // Lifted before the hold ran out: a tap
    if (holdRef.current?.id === b.id) {
      cancelHold();
      onOpen(b.id);
      return;
    }
    endDrag(true);
  };

  const onPointerCancel = () => {
    cancelHold();
    endDrag(false);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>, b: ScheduleBlock) => {
    const hold = holdRef.current;
    if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > HOLD_TOLERANCE_PX) cancelHold();
    const drag = dragRef.current;
    const track = trackRef.current;
    if (!drag || drag.preview.id !== b.id || !track) return;
    const rect = track.getBoundingClientRect();
    const dx = e.clientX - rect.left - drag.preview.startX;
    if (!drag.preview.moved && Math.abs(dx) <= DRAG_THRESHOLD_PX) return;

    const clamp = (min: number) => Math.max(DAY_START_MIN, Math.min(latestStart(b), min));
    const raw = clamp(drag.preview.origStart + (dx / rect.width) * TRACK_MIN);
    const previewStart = clamp(Math.round(raw / SNAP_MIN) * SNAP_MIN);

    drag.el.style.transform = `translateX(${((raw - drag.preview.origStart) / TRACK_MIN) * rect.width}px)`;
    if (!drag.preview.moved || previewStart !== drag.preview.previewStart) {
      drag.preview = { ...drag.preview, previewStart, moved: true };
      setDragPreview(drag.preview);
    }
  };

  // Also runs on cancel / lost capture, where the block simply returns to its slot
  const endDrag = (commit: boolean) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    drag.el.style.transform = "";
    setDragPreview(null);
    if (!commit) return;
    const { id, moved, lifted, previewStart, origStart } = drag.preview;
    // A block held and put back down where it was is not a tap
    if (!moved) {
      if (!lifted) onOpen(id);
    } else if (previewStart !== origStart) move(id, previewStart);
  };

  const move = (id: string, startMin: number) => {
    onMove(id, startMin);
    const block = blocks.find((b) => b.id === id);
    if (block) announce(`${block.title} moved to ${formatClock(startMin)}`);
  };

  // Compute non-overlapping vertical lanes (accounts for the minimum block width
  // and live drag preview so colliding blocks glide smoothly down as you drag).
  const LANE_STRIDE = BLOCK_H + LANE_GAP;

  const laneById: Record<string, number> = {};
  const laneEnds: number[] = [];
  const laneOrder = [...blocks, ...events].sort((a, z) => {
    const as = dragPreview?.id === a.id ? dragPreview.previewStart : a.startMin;
    const zs = dragPreview?.id === z.id ? dragPreview.previewStart : z.startMin;
    if (as !== zs) return as - zs;
    return a.id.localeCompare(z.id);
  });
  for (const b of laneOrder) {
    const start = dragPreview?.id === b.id ? dragPreview.previewStart : Math.max(b.startMin, DAY_START_MIN);
    const end = start + Math.max(b.durationMin, MIN_BLOCK_MIN);
    let lane = laneEnds.findIndex((le) => le <= start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(end);
    } else {
      laneEnds[lane] = end;
    }
    laneById[b.id] = lane;
  }
  const laneCount = Math.max(1, laneEnds.length);
  const trackHeight = LANE_TOP + laneCount * BLOCK_H + (laneCount - 1) * LANE_GAP + 8;

  return (
    <div
      ref={scrollerRef}
      data-testid="day-scroller"
      onWheel={takeOver}
      onTouchStart={takeOver}
      onPointerDown={takeOver}
      onKeyDown={takeOver}
      className="dl-scroll dl-hscroll dl-fade-x -mx-5 mt-5 overflow-x-auto px-5 pt-1 pb-2 md:-mx-6 md:px-6"
    >
      <div
        ref={trackRef}
        className="relative select-none"
        style={{
          width: `${TRACK_HOURS * HOUR_PX}px`,
          height: `${trackHeight}px`,
          transition: "height 0.35s cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        {/* Hour lines, each with its label centred on it */}
        {Array.from({ length: TRACK_HOURS }).map((_, i) => (
          <div key={i} className="pointer-events-none absolute top-0 bottom-0" style={{ left: i * HOUR_PX }}>
            <span className="absolute -translate-x-1/2 text-[11px] font-medium text-[var(--dl-ink-3)]">
              {String(i + 6).padStart(2, "0")}:00
            </span>
            {/* Every third hour is drawn a little stronger */}
            <span className={`absolute top-6 bottom-0 w-px ${i % 3 === 0 ? "bg-[var(--dl-line-2)]" : "bg-[var(--dl-track)]"}`} />
          </div>
        ))}

        {blocks.map((b) => {
          const drag = dragPreview?.id === b.id ? dragPreview : null;
          const isNow = b.id === currentId;
          const lane = laneById[b.id] ?? 0;
          const topPx = LANE_TOP + lane * LANE_STRIDE;
          const width = `max(${MIN_BLOCK_PX}px, calc(${pct(b.durationMin)} - 4px))`;
          const wide = b.durationMin >= 75;
          return (
            <React.Fragment key={b.id}>
              {drag && (
                <div
                  aria-hidden="true"
                  data-testid="drop-slot"
                  className="pointer-events-none absolute h-[72px] rounded-[21px] border-2 border-dashed border-[var(--dl-primary)] bg-[var(--dl-primary-soft)]"
                  style={{
                    top: `${topPx - 3}px`,
                    left: `calc(${pct(drag.previewStart - DAY_START_MIN)} - 3px)`,
                    width: `calc(${width} + 6px)`,
                    transition: "top 0.3s cubic-bezier(0.22, 1, 0.36, 1)",
                  }}
                />
              )}
              <div
                className={`absolute h-[66px] ${drag ? "z-30" : ""}`}
                style={{
                  top: `${topPx}px`,
                  left: pct(b.startMin - DAY_START_MIN),
                  width,
                  transition: "top 0.35s cubic-bezier(0.22, 1, 0.36, 1)",
                }}
              >
                {drag && (
                  <span
                    data-testid="drag-time"
                    className="pointer-events-none absolute -top-[27px] left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[var(--dl-ink)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--dl-bg)] shadow-md tabular-nums"
                  >
                    {formatClock(drag.previewStart)}–{formatClock(drag.previewStart + b.durationMin)}
                  </span>
                )}
                <div
                  role="button"
                  tabIndex={0}
                  aria-label={`${b.title}, ${formatClock(b.startMin)} to ${formatClock(b.startMin + b.durationMin)}. Left and right arrow keys move it`}
                  title={`${b.title} (${formatClock(b.startMin)}–${formatClock(b.startMin + b.durationMin)}) · Drag to move or tap to open`}
                  onPointerDown={(e) => onPointerDown(e, b)}
                  onPointerMove={(e) => onPointerMove(e, b)}
                  onPointerUp={() => onPointerUp(b)}
                  onPointerCancel={onPointerCancel}
                  onLostPointerCapture={() => endDrag(false)}
                  // A long press must lift the block, not open the system menu
                  onContextMenu={(e) => holdRef.current || dragRef.current ? e.preventDefault() : undefined}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onOpen(b.id);
                    }
                    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                      e.preventDefault();
                      const step = e.key === "ArrowLeft" ? -SNAP_MIN : SNAP_MIN;
                      const to = Math.max(DAY_START_MIN, Math.min(latestStart(b), b.startMin + step));
                      if (to !== b.startMin) move(b.id, to);
                    }
                  }}
                  // Finished or already over: fades back (see .dl-block in globals.css)
                  data-past={b.done || b.startMin + b.durationMin <= nowMin || undefined}
                  className={`dl-block group relative h-full w-full overflow-hidden rounded-[18px] text-left text-white select-none touch-manipulation [-webkit-touch-callout:none] ${
                    drag
                      ? `transition-none cursor-grabbing opacity-95 shadow-[0_14px_28px_-18px_rgba(14,21,48,0.55)] ${
                          drag.lifted ? "scale-105" : ""
                        }`
                      : "cursor-grab transition-[translate,box-shadow] duration-200 hover:-translate-y-0.5"
                  }`}
                  style={{
                    // The block happening now is ringed in its own colour
                    ...(isNow && !drag
                      ? { boxShadow: `0 0 0 3px var(--dl-surface), 0 0 0 5px var(--dl-tone-${b.tone})` }
                      : {}),
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="dl-block-fill pointer-events-none absolute inset-0 overflow-hidden rounded-[18px]"
                    style={{ background: DAY_GRADIENT[b.tone] }}
                  >
                    <span className="absolute -top-6 -right-6 h-16 w-16 rounded-full bg-white/15" />
                  </span>
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-2 right-2 flex h-6 w-6 items-center justify-center rounded-full bg-white/25 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                  >
                    <Maximize2 className="h-3 w-3" />
                  </span>
                  <div className="dl-block-text relative px-3 py-2.5">
                    <p className={`pr-5 font-semibold leading-tight ${wide ? "truncate text-[13px]" : "line-clamp-2 text-[12px]"}`}>
                      {b.title}
                    </p>
                    {wide && (
                      <p className="mt-1 truncate text-[11.5px] text-white/80">
                        {formatClock(b.startMin)}–{formatClock(b.startMin + b.durationMin)} · {b.subtitle}
                      </p>
                    )}
                  </div>
                  {isNow && (
                    <>
                      {b.subtasksDone !== undefined && (
                        <span className="absolute bottom-2 left-3 flex items-center gap-1 text-[10.5px] font-semibold text-white/85 tabular-nums">
                          <ListChecks aria-hidden="true" className="h-3 w-3" />
                          {b.subtasksDone}/{b.subtasksTotal}
                        </span>
                      )}
                      <span className="absolute right-2.5 bottom-2 rounded-full bg-white/25 px-1.5 py-0.5 text-[9.5px] font-bold tracking-wider uppercase">
                        Now
                      </span>
                    </>
                  )}
                </div>
              </div>
            </React.Fragment>
          );
        })}

        {events.map((e) => (
          <button
            key={e.id}
            type="button"
            onClick={onOpenEvent}
            aria-label={`${e.title}, ${formatClock(e.startMin)}, from the Calendar`}
            title={`${e.title} (${formatClock(e.startMin)}) · Tap to open the Calendar`}
            className={`absolute h-[66px] cursor-pointer overflow-hidden rounded-[18px] border px-3 py-2.5 text-left ${
              e.done || e.startMin + e.durationMin <= nowMin ? "opacity-60" : ""
            }`}
            style={{
              top: `${LANE_TOP + (laneById[e.id] ?? 0) * LANE_STRIDE}px`,
              // One before 06:00 waits at the start of the track
              left: pct(Math.max(0, e.startMin - DAY_START_MIN)),
              width: `max(${MIN_BLOCK_PX}px, calc(${pct(e.durationMin - Math.max(0, DAY_START_MIN - e.startMin))} - 4px))`,
              background: `var(--dl-soft-${e.tone})`,
              borderColor: `color-mix(in srgb, var(--dl-tone-${e.tone}) 30%, transparent)`,
              color: `var(--dl-tone-${e.tone})`,
              transition: "top 0.35s cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          >
            <span className="line-clamp-2 text-[12px] leading-tight font-semibold">{e.title}</span>
            <span className="mt-0.5 block truncate text-[10.5px] opacity-80">{formatClock(e.startMin)} · Calendar</span>
          </button>
        ))}

        {/* Current time: the line marks the exact minute, the pill stays inside the track */}
        {nowMin >= DAY_START_MIN && (
          <div data-testid="now-line" className="pointer-events-none absolute inset-x-0 top-5 bottom-0 z-10">
            <span
              suppressHydrationWarning
              className="absolute top-0 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--dl-coral)] px-1.5 py-0.5 text-[10.5px] font-bold text-[var(--dl-on-tone)] tabular-nums"
              style={{ left: `clamp(22px, ${pct(nowMin - DAY_START_MIN)}, calc(100% - 22px))` }}
            >
              {nowLabel}
            </span>
            <span
              data-testid="now-bar"
              className="absolute top-2 bottom-0 w-[2px] -translate-x-1/2 bg-[var(--dl-coral)]"
              style={{ left: pct(nowMin - DAY_START_MIN) }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

/** 18 columns, one per hour from 06 to 23, derived from the blocks so it follows every drag. */
function BusyHours({ blocks, nowMin }: { blocks: ScheduleBlock[]; nowMin: number }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const currentHour = Math.floor(nowMin / 60);
  const hours = Array.from({ length: TRACK_HOURS }, (_, i) => {
    const hour = i + 6;
    const from = hour * 60;
    const overlap = (b: ScheduleBlock) =>
      Math.min(from + 60, b.startMin + b.durationMin) - Math.max(from, b.startMin);
    const main = [...blocks].sort((a, b) => overlap(b) - overlap(a))[0];
    return { hour, busy: coveredMinutes(blocks, from, from + 60), tone: main?.tone ?? "blue" };
  });
  const hoveredHour = hours.find((h) => h.hour === hovered);

  return (
    <div className="mt-4 rounded-2xl border border-[var(--dl-line)] p-3.5">
      <div className="mb-2 flex items-center justify-between text-[11.5px]">
        <span className="font-semibold tracking-[0.12em] uppercase text-[var(--dl-ink-3)]">Busy hours</span>
        <span className="text-[var(--dl-ink-2)] tabular-nums">
          {hoveredHour
            ? `${formatClock(hoveredHour.hour * 60)} · ${hoveredHour.busy}m busy`
            : "Hover a bar"}
        </span>
      </div>
      <div className="flex h-[76px] items-end gap-[3px]" onMouseLeave={() => setHovered(null)}>
        {hours.map(({ hour, busy, tone }) => {
          const isCurrent = hour === currentHour;
          const isHovered = hour === hovered;
          return (
            <div
              key={hour}
              data-hour={hour}
              onMouseEnter={() => setHovered(hour)}
              className="flex h-full min-w-0 flex-1 cursor-pointer flex-col items-center justify-end gap-1"
            >
              <div className="relative w-full flex-1 overflow-hidden rounded-md bg-[var(--dl-track)]">
                <div
                  className="absolute inset-x-0 bottom-0 rounded-md transition-[height,opacity] duration-300"
                  style={{
                    height: `${(busy / 60) * 100}%`,
                    background: DAY_GRADIENT[tone],
                    // Hours gone by fade furthest; the current one stands out
                    opacity: hour < currentHour ? 0.45 : isCurrent ? 1 : 0.85,
                  }}
                />
                {(isHovered || isCurrent) && (
                  <span
                    className={`absolute inset-0 rounded-md ring-2 ring-inset ${
                      isHovered ? "ring-[var(--dl-primary)]" : "ring-[var(--dl-coral)]"
                    }`}
                  />
                )}
              </div>
              <span
                className={`text-[9.5px] tabular-nums ${
                  isCurrent
                    ? "font-bold text-[var(--dl-coral)]"
                    : isHovered
                    ? "font-bold text-[var(--dl-primary)]"
                    : "text-[var(--dl-ink-3)]"
                }`}
              >
                {hour % 3 === 0 || isCurrent ? hour : "·"}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** How many rows show before the rest goes behind the +N pill. */
const ATTENTION_ROWS = 5;

interface AttentionRow {
  id: string;
  /** Whether it waits on you now. */
  due: boolean;
  /** Days until it matters; the lowest comes first. */
  inDays: number;
  title: string;
  sub: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: ToneKey;
  view: ViewId;
  done: boolean;
  action?: { label: string; run: (e: React.MouseEvent) => void };
}

export function NeedsAttention() {
  const {
    state,
    waterPlant,
    payBill,
    toggleSharedListItem,
    callContact,
    setActiveView,
    showToast,
    todayKey,
  } = usePlanner();
  const [expanded, setExpanded] = useState(false);
  // A row that was ticked here stays, in its place, for as long as the page is open
  const [ticked, setTicked] = useState<Record<string, number>>({});

  const plantRow = (plant: PlantItem): AttentionRow => {
    const due = plant.daysUntilWater;
    const done = due > 0;
    const late = Math.abs(due);
    return {
      id: plant.id,
      due: !done,
      inDays: due,
      title: `Water ${plant.name}`,
      sub: done
        ? `Watered · next in ${due} ${due === 1 ? "day" : "days"}`
        : late === 0
        ? "Due today"
        : `${late} ${late === 1 ? "day" : "days"} late`,
      icon: Flower2,
      tone: "green",
      view: "family",
      done,
      action: {
        label: "Watered",
        run: (e) => {
          // Watering can't be undone, so a second tap just reassures
          if (done) {
            showToast({
              title: `${plant.name} is happy`,
              subtitle: `Next drink in ${due} ${due === 1 ? "day" : "days"}.`,
              tone: "green",
              icon: "plant",
            });
            return;
          }
          waterPlant(plant.id);
          triggerBurst(e, "Watered! 🌱", 740);
        },
      },
    };
  };

  const billRow = (bill: BillItem): AttentionRow => {
    const { days, label } = billDue(bill, todayKey);
    return {
      id: bill.id,
      due: !bill.paid && days <= 7,
      inDays: days,
      title: `${bill.name} · ${formatMoney(bill.amount)}`,
      sub: bill.paid ? "Paid" : label,
      icon: ReceiptText,
      tone: "sun",
      view: "money",
      done: bill.paid,
      action: {
        label: bill.paid ? "Paid" : "Mark as paid",
        run: (e) => {
          payBill(bill.id);
          if (!bill.paid) triggerBurst(e, "Paid! 💸", 760);
        },
      },
    };
  };

  // A chore has no date: it comes after what is due by tomorrow
  const choreRow = (chore: SharedListItem): AttentionRow => ({
    id: chore.id,
    due: !chore.done,
    inDays: 2,
    title: chore.text,
    sub: chore.done ? "Done" : "Your chore",
    icon: Wrench,
    tone: "violet",
    view: "family",
    done: chore.done,
    action: {
      label: "Done",
      run: (e) => {
        toggleSharedListItem(chore.id);
        if (!chore.done) triggerBurst(e, "Done! ✨", 780);
      },
    },
  });

  const birthdayRow = (person: BirthdayItem): AttentionRow => ({
    id: person.id,
    due: person.daysLeft <= 14,
    inDays: person.daysLeft,
    title: `${person.name}'s birthday${turnsLabel(person)}`,
    sub: person.daysLeft === 0 ? "Today" : `In ${person.daysLeft} ${person.daysLeft === 1 ? "day" : "days"}`,
    icon: Cake,
    tone: "pink",
    view: "family",
    done: false,
  });

  const contactRow = (contact: ContactBubble): AttentionRow => ({
    id: contact.id,
    due: longSilent.includes(contact),
    inDays: 10,
    title: `Call ${contact.name}`,
    sub: contact.daysSince === 0 ? "Caught up today" : `${contact.daysSince} days since you spoke`,
    icon: Phone,
    tone: "coral",
    view: "family",
    done: contact.daysSince === 0,
    action: {
      label: "Called",
      run: (e) => {
        callContact(contact.id);
        triggerBurst(e, "Called! 💕", 760);
      },
    },
  });

  const tripRow = (trip: TripItem): AttentionRow => {
    const toPack = trip.packing.filter((p) => !state.packed[p.id]).length;
    return {
      id: trip.id,
      due: toPack > 0 && trip.daysAway <= 28,
      inDays: trip.daysAway,
      title: `${trip.title}: ${toPack} to pack`,
      sub: trip.daysAway === 0 ? "Today" : `In ${trip.daysAway} ${trip.daysAway === 1 ? "day" : "days"}`,
      icon: Plane,
      tone: "sky",
      view: "plans",
      done: toPack === 0,
    };
  };

  const byDays = (a: { daysAway: number }, b: { daysAway: number }) => a.daysAway - b.daysAway;
  // The two most overdue a call: from two weeks on, or as often as their form says
  const silence = (c: ContactBubble) => c.daysSince / (c.everyDays ?? 14);
  const contacts = [...state.contacts].sort((a, b) => silence(b) - silence(a));
  const longSilent = contacts.filter((c) => silence(c) >= 1).slice(0, 2);
  const place = (row: AttentionRow) => ticked[row.id] ?? row.inDays;
  const rows = [
    ...state.plants.map(plantRow),
    ...state.bills.map(billRow),
    ...state.sharedLists.filter((i) => i.list === "chores" && !state.family.slice(1).some((m) => m.id === i.assigneeId)).map(choreRow),
    ...state.birthdays.map(birthdayRow),
    ...contacts.map(contactRow),
    ...state.trips.filter((t) => t.daysAway >= 0).sort(byDays).slice(0, 1).map(tripRow),
  ]
    .filter((row) => row.due || row.id in ticked)
    .sort((a, b) => place(a) - place(b));
  const main = rows.slice(0, ATTENTION_ROWS);
  const more = rows.slice(ATTENTION_ROWS);

  const open = (rows: AttentionRow[]) => rows.filter((r) => !r.done).length;
  const total = open(main) + open(more);

  return (
    <div className="dl-card p-5 md:p-6 lg:col-span-5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--dl-soft-coral)] text-[var(--dl-coral)]">
            <Bell className="h-[18px] w-[18px]" />
          </span>
          <div>
            <h2 className="dl-label">Needs attention</h2>
            <p className="text-[12px] text-[var(--dl-ink-2)]">
              {total === 0
                ? "All clear. Nothing is waiting on you."
                : `${total} ${total === 1 ? "thing" : "things"} from Money, Family and Plans`}
            </p>
          </div>
        </div>
        {more.length > 0 && (
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={expanded ? "Show fewer" : `Show ${open(more) || "completed"} more`}
            onClick={() => setExpanded((v) => !v)}
            className="shrink-0 rounded-full bg-[var(--dl-soft-ink)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--dl-ink-2)] transition-colors hover:text-[var(--dl-ink)] cursor-pointer"
          >
            {expanded ? "Less" : open(more) > 0 ? `+${open(more)}` : "More"}
          </button>
        )}
      </div>

      <div className="mt-4 divide-y divide-[var(--dl-line)]">
        {(expanded ? [...main, ...more] : main).map((row) => {
          const Icon = row.icon;
          return (
            <div key={row.id} className="flex items-center justify-between gap-2 py-2.5">
              <button
                type="button"
                onClick={() => setActiveView(row.view)}
                className={`flex min-w-0 flex-1 items-center gap-3 text-left transition-opacity cursor-pointer ${
                  row.done ? "opacity-60" : ""
                }`}
              >
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]"
                  style={{
                    background: `var(--dl-soft-${row.tone})`,
                    color: `var(--dl-tone-${row.tone})`,
                  }}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span
                    className={`block truncate text-[13px] font-semibold text-[var(--dl-ink)] ${
                      row.done ? "line-through" : ""
                    }`}
                  >
                    {row.title}
                  </span>
                  <span className="block truncate text-[11px] text-[var(--dl-ink-3)]">{row.sub}</span>
                </span>
              </button>
              {row.action && (
                <button
                  type="button"
                  aria-pressed={row.done}
                  aria-label={`${row.action.label}: ${row.title}`}
                  onClick={(e) => {
                    setTicked((t) => ({ [row.id]: row.inDays, ...t }));
                    row.action?.run(e);
                  }}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11.5px] font-semibold transition-colors cursor-pointer active:scale-95 ${
                    row.done
                      ? "border-transparent bg-[var(--dl-mint-soft)] text-[var(--dl-mint)]"
                      : "border-[var(--dl-line)] bg-[var(--dl-surface)] text-[var(--dl-ink)] hover:border-[var(--dl-line-2)] hover:bg-[var(--dl-surface-2)]"
                  }`}
                >
                  <Check className="h-3 w-3" strokeWidth={2.5} />
                  {row.action.label}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}


/** The countdown. Only this ticks each second, and only while the timer runs. */
function FocusDial({ mode, endsAt, pausedSeconds }: { mode: number; endsAt: number | null; pausedSeconds: number }) {
  const running = endsAt !== null;
  const now = useNow(running ? 1000 : 60 * 1000);
  const secondsLeft =
    endsAt === null
      ? pausedSeconds
      : Math.min(mode * 60, Math.max(0, Math.ceil((endsAt - now.getTime()) / 1000)));
  const timerProgress = 1 - secondsLeft / (mode * 60);
  const totalTicks = 60;
  return (
    <div className="my-7 flex justify-center">
      <div className="relative h-[228px] w-[228px] flex items-center justify-center">
        <svg viewBox="0 0 240 240" className="h-full w-full">
          <circle
            cx="120"
            cy="120"
            r="94"
            fill="none"
            stroke="var(--dl-track)"
            strokeWidth="4"
          />
          {Array.from({ length: totalTicks }).map((_, i) => {
            const angle = (i / totalTicks) * 360 - 90;
            const active = i / totalTicks <= timerProgress;
            return (
              <line
                key={i}
                x1="120"
                y1="14"
                x2="120"
                y2={i % 5 === 0 ? "24" : "20"}
                stroke={active ? "var(--dl-mint)" : "var(--dl-line-2)"}
                strokeWidth={i % 5 === 0 ? "2" : "1.2"}
                strokeLinecap="round"
                transform={`rotate(${angle + 90} 120 120)`}
              />
            );
          })}
          <circle cx="120" cy="120" r="82" fill="var(--dl-surface-2)" />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="dl-eyebrow text-[10px]">
            {running ? "FOCUSING" : "READY"}
          </span>
          <div className="dl-font-display text-[48px] leading-none text-[var(--dl-ink)] tabular-nums mt-1">
            {String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:
            {String(secondsLeft % 60).padStart(2, "0")}
          </div>
          <span className="mt-1.5 text-[12px] text-[var(--dl-ink-3)]">
            of {mode} min
          </span>
        </div>
      </div>
    </div>
  );
}

/** Minutes in a length such as "45m", "1h" or "1h 30m"; 0 when it holds none. */
const lengthMin = (text: string) =>
  Number(/([\d.]+)\s*h/.exec(text)?.[1] ?? 0) * 60 + Number(/(\d+)\s*m/.exec(text)?.[1] ?? 0);

/** Tapping a task's title opens its form. */
const EditTitle = ({ title, onEdit }: { title: string; onEdit: () => void }) => (
  <button
    type="button"
    aria-label={`Edit: ${title}`}
    title="Edit"
    onClick={onEdit}
    className="cursor-pointer text-left hover:text-[var(--dl-primary)] hover:underline"
  >
    {title}
  </button>
);

const listTitle = () => document.getElementById("today-list");

export function TodayView() {
  const {
    state,
    addWater,
    toggleTask,
    toggleStarTask,
    toggleSubtask,
    addTask,
    deleteTask,
    toggleHabitDay,
    toggleHabitToday,
    setMood,
    startFocusTimer,
    pauseFocusTimer,
    resetFocusTimer,
    todayKey,
    setActiveView,
    updateBookPage,
    moveBlock,
    setSelectedBlockId,
    toggleCalendarEvent,
    moveCalendarEvent,
    deleteCalendarEvent,
    setQuickAddOpen,
    setEditing,
  } = usePlanner();

  const [newTask, setNewTask] = useState("");
  const [expandedTask, setExpandedTask] = useState<string | null>(null);
  const [lastHabitId, setLastHabitId] = useState<string | null>(null);

  const now = useNow(60 * 1000);
  const liveNowMin = now.getHours() * 60 + now.getMinutes();
  const events = todaysEvents(state.calendarEvents, todayKey);
  const plan = [...state.blocks, ...events];
  const day = getDayStatus(plan, liveNowMin);
  // For the example in an empty day: an hour that is over would be read as tomorrow
  const nextHour = Math.min(23, now.getHours() + 1);
  const plannedMin = plan.reduce((sum, b) => sum + b.durationMin, 0);
  const freeMin = DAY_END_MIN - DAY_START_MIN - coveredMinutes(plan, DAY_START_MIN, DAY_END_MIN);
  const moodColor = state.todayMood !== null ? MOOD_COLORS[state.todayMood] : null;

  // One bar per day of this week, from the day records
  const todayIdx = weekdayIndex(todayKey);
  const records = weekRecords(state);
  const weekDates = weekKeys(todayKey);
  const weekFocus = weekDates.map((key, i) => ({
    day: WEEKDAY_SHORT[i],
    date: fromKey(key).getDate(),
    hours: (records[i]?.focusMinutes ?? 0) / 60,
    active: i === todayIdx,
  }));
  const weekFocusTotal = weekFocus.reduce((sum, d) => sum + d.hours, 0);
  // Average over the days that have a record, not days that were never opened
  const daysSoFar = Math.max(1, records.slice(0, todayIdx + 1).filter(Boolean).length);

  // Focus timer: the store owns it, this only derives what to show
  const { mode, endsAt } = state.focusTimer;
  const running = endsAt !== null;
  const [pickedTaskId, setPickedTaskId] = useState<string | null>(null);
  const wantedTaskId = pickedTaskId ?? state.focusTimer.taskId;
  const focusTaskId =
    state.tasks.find((t) => t.id === wantedTaskId)?.id ?? state.tasks[0]?.id ?? "";

  const totalSpentToday = state.expenses.reduce((s, e) => s + e.amount, 0);
  const leftToday = Math.max(0, state.dailyBudget - totalSpentToday);
  const currentBook = state.books.find((b) => b.status === "reading") ??
    state.books[0] ?? { id: "", title: "No book yet", status: "want" as const, cover: undefined, fileHash: undefined, pages: 1, currentPage: 0 };
  const localCover = useLocalFile(currentBook.fileHash)?.cover;
  const bookPct = Math.round((currentBook.currentPage / currentBook.pages) * 100);
  // Tasks added in the Calendar show on their day; a missed one stays until it is ticked
  const calendarTasks = state.calendarEvents.filter(
    (e) => e.kind === "task" && (e.date === todayKey || (e.date < todayKey && !e.done))
  );
  const tasksCount = state.tasks.length + calendarTasks.length;
  const doneTasksCount = [...state.tasks, ...calendarTasks].filter((t) => t.done).length;
  const workLeft = state.tasks.reduce((sum, t) => sum + (t.done ? 0 : lengthMin(t.duration)), 0);
  const tasksPct = Math.round((doneTasksCount / Math.max(1, tasksCount)) * 100);
  const habitsDoneCount = state.habits.filter((h) => h.days[todayIdx] || h.doneToday).length;

  const nextBill = state.bills
    .filter((b) => !b.paid)
    .map((b) => ({ name: b.name, days: billDue(b, todayKey).days }))
    .sort((a, b) => a.days - b.days)[0];
  const nextTrip = state.trips
    .filter((t) => t.daysAway >= 0)
    .sort((a, b) => a.daysAway - b.daysAway)[0];
  const nextBirthday = [...state.birthdays].sort((a, b) => a.daysLeft - b.daysLeft)[0];

  const topThree = state.tasks.filter((t) => t.starred);
  const laterToday = state.tasks.filter((t) => !t.starred);

  return (
    <div className="space-y-5 max-w-[1040px] mx-auto anim-in">
      {/* Hero Illustrated Landscape + 24h Dial */}
      <HeroScene />

      {/* 5 Pastel KPI Action Cards */}
      <section className="dl-no-reveal grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-5">
        {/* Water */}
        <div
          onClick={() => setActiveView("health")}
          className="dl-card group relative overflow-hidden rounded-[22px] p-4 flex flex-col justify-between min-h-[150px] transition-all hover:-translate-y-1 cursor-pointer"
          style={{
            background: "linear-gradient(150deg, var(--dl-soft-sky) 0%, var(--dl-soft-sky) 55%, var(--dl-surface) 130%)",
            borderColor: "color-mix(in srgb, var(--dl-tone-sky) 18%, transparent)",
          }}
        >
          <div className="pointer-events-none absolute -right-5 -top-5 h-24 w-24 rounded-full bg-[#1d8fe1]/15 transition-transform duration-300 group-hover:scale-125" />
          <div className="flex items-center justify-between gap-2 relative">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#1d8fe1] text-white shadow-sm">
                <Droplets className="h-4 w-4" />
              </span>
              <span className="text-[12.5px] font-semibold text-[#1d8fe1]">Water</span>
            </div>
            <button
              type="button"
              aria-label="Add glass of water"
              onClick={(e) => {
                e.stopPropagation();
                addWater(1);
                triggerBurst(e, "Hydrated! 💧", 740);
              }}
              className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--dl-raised)] text-[#1d8fe1] shadow-sm transition-transform hover:scale-110 active:scale-95 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
            </button>
          </div>
          <div className="mt-3 relative">
            <div className="flex items-baseline gap-1 text-[var(--dl-ink)]">
              <span className="dl-font-display text-[30px] leading-none">{state.waterGlasses}</span>
              <span className="text-[12px] text-[var(--dl-ink-2)]">/ {state.waterGoal} glasses</span>
            </div>
            <div className="mt-1 text-[11px] text-[var(--dl-ink-2)]">
              {Math.max(0, state.waterGoal - state.waterGlasses)} more to go
            </div>
            <div className="mt-2.5 h-1.5 w-full rounded-full bg-white/70 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#1d8fe1] transition-all duration-500"
                style={{ width: `${Math.min(100, (state.waterGlasses / state.waterGoal) * 100)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Steps */}
        <button
          type="button"
          onClick={() => setActiveView("health")}
          className="dl-card group relative overflow-hidden rounded-[22px] p-4 flex flex-col justify-between min-h-[146px] text-left transition-all hover:-translate-y-1 cursor-pointer"
          style={{
            background: "linear-gradient(150deg, var(--dl-soft-green) 0%, var(--dl-soft-green) 55%, var(--dl-surface) 130%)",
            borderColor: "color-mix(in srgb, var(--dl-tone-green) 18%, transparent)",
          }}
        >
          <div className="pointer-events-none absolute -right-5 -top-5 h-24 w-24 rounded-full bg-[#0e9f6e]/15 transition-transform duration-300 group-hover:scale-125" />
          <div className="flex items-center gap-2 relative">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0e9f6e] text-white shadow-sm">
              <Footprints className="h-4 w-4" />
            </span>
            <span className="text-[12.5px] font-semibold text-[#0e9f6e]">Steps</span>
          </div>
          <div className="mt-3 relative w-full">
            <div className="flex items-baseline gap-1 text-[var(--dl-ink)]">
              <span className="dl-font-display text-[30px] leading-none">{state.steps}</span>
              <span className="text-[12px] text-[var(--dl-ink-2)]">/ 8k</span>
            </div>
            <div className="mt-1 text-[11px] text-[var(--dl-ink-2)] truncate">
              {Math.max(0, state.stepsGoal - state.steps).toLocaleString("en-US")} to your 8,000 goal
            </div>
            <div className="mt-2.5 h-1.5 w-full rounded-full bg-white/70 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#0e9f6e] transition-all duration-500"
                style={{ width: `${Math.min(100, (state.steps / state.stepsGoal) * 100)}%` }}
              />
            </div>
          </div>
        </button>

        {/* Reading */}
        <div
          onClick={() => setActiveView("library")}
          className="dl-card group relative overflow-hidden rounded-[22px] p-4 flex flex-col justify-between min-h-[146px] transition-all hover:-translate-y-1 cursor-pointer"
          style={{
            background: "linear-gradient(150deg, var(--dl-soft-violet) 0%, var(--dl-soft-violet) 55%, var(--dl-surface) 130%)",
            borderColor: "color-mix(in srgb, var(--dl-tone-violet) 18%, transparent)",
          }}
        >
          <div className="pointer-events-none absolute -right-5 -top-5 h-24 w-24 rounded-full bg-[#7c5cff]/15 transition-transform duration-300 group-hover:scale-125" />
          <div className="flex items-center justify-between gap-1.5 relative">
            <div className="flex items-center gap-2 min-w-0">
              {/* An added book, or none, has no stock picture to stand in for it */}
              {localCover || currentBook.cover || (currentBook.id && !currentBook.fileHash) ? (
                <img
                  src={localCover || currentBook.cover || "/covers/lantern-keeper.webp"}
                  alt=""
                  className="h-8 w-8 rounded-lg object-cover shadow-sm shrink-0"
                />
              ) : (
                <span aria-hidden="true" className="h-8 w-8 shrink-0 rounded-lg" style={{ background: "var(--dl-tone-violet)" }} />
              )}
              <span className="text-[12.5px] font-semibold text-[#6a4de0] truncate">Reading</span>
            </div>
            <button
              type="button"
              disabled={currentBook.status !== "reading"}
              onClick={(e) => {
                e.stopPropagation();
                updateBookPage(currentBook.id, currentBook.currentPage + 10);
                triggerBurst(e, "+10 pages!", 700);
              }}
              className="rounded-full bg-[var(--dl-raised)] px-2 py-0.5 text-[11px] font-bold text-[#6a4de0] shadow-xs hover:scale-105 cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-default disabled:hover:scale-100"
            >
              +10
            </button>
          </div>
          <div className="mt-3 relative">
            <div className="flex items-baseline gap-1.5 text-[var(--dl-ink)]">
              <span className="dl-font-display text-[30px] leading-none">{bookPct}%</span>
              <span className="text-[11px] text-[var(--dl-ink-2)] truncate">
                p. {currentBook.currentPage}/{currentBook.pages}
              </span>
            </div>
            <div className="mt-1 text-[11px] text-[var(--dl-ink-2)] truncate">
              {currentBook.title}
            </div>
            <div className="mt-2.5 h-1.5 w-full rounded-full bg-white/70 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#7c5cff] transition-all duration-500"
                style={{ width: `${bookPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Left today */}
        <button
          type="button"
          onClick={() => setActiveView("money")}
          className="dl-card group relative overflow-hidden rounded-[22px] p-4 flex flex-col justify-between min-h-[146px] text-left transition-all hover:-translate-y-1 cursor-pointer"
          style={{
            background: "linear-gradient(150deg, var(--dl-soft-sun) 0%, var(--dl-soft-sun) 55%, var(--dl-surface) 130%)",
            borderColor: "color-mix(in srgb, var(--dl-tone-sun) 18%, transparent)",
          }}
        >
          <div className="pointer-events-none absolute -right-5 -top-5 h-24 w-24 rounded-full bg-[#d48a00]/15 transition-transform duration-300 group-hover:scale-125" />
          <div className="flex items-center gap-2 relative">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#d48a00] text-white shadow-sm">
              <Wallet className="h-4 w-4" />
            </span>
            <span className="text-[12.5px] font-semibold text-[#b87600]">Left today</span>
          </div>
          <div className="mt-3 relative w-full">
            <div className="flex items-baseline gap-1.5 text-[var(--dl-ink)]">
              <span className="dl-font-display text-[30px] leading-none">{formatMoney(leftToday, { round: true })}</span>
              <span className="text-[12px] text-[var(--dl-ink-2)]">of {formatMoney(state.dailyBudget)}</span>
            </div>
            <div className="mt-1 text-[11px] text-[var(--dl-ink-2)] truncate">
              {!nextBill
                ? "No bills waiting"
                : nextBill.days < 0
                ? `${nextBill.name} is overdue`
                : nextBill.days === 0
                ? `${nextBill.name} due today`
                : `${nextBill.name} due in ${nextBill.days}d`}
            </div>
            <div className="mt-2.5 h-1.5 w-full rounded-full bg-white/70 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#d48a00] transition-all duration-500"
                style={{ width: `${Math.min(100, (totalSpentToday / state.dailyBudget) * 100)}%` }}
              />
            </div>
          </div>
        </button>

        {/* Coming up */}
        <button
          type="button"
          onClick={() => setActiveView("plans")}
          className="dl-card group relative overflow-hidden rounded-[22px] p-4 flex flex-col justify-between min-h-[146px] text-left transition-all hover:-translate-y-1 cursor-pointer col-span-2 sm:col-span-1"
          style={{
            background: "linear-gradient(150deg, var(--dl-soft-coral) 0%, var(--dl-soft-coral) 55%, var(--dl-surface) 130%)",
            borderColor: "color-mix(in srgb, var(--dl-tone-coral) 18%, transparent)",
          }}
        >
          <div className="pointer-events-none absolute -right-5 -top-5 h-24 w-24 rounded-full bg-[#e5486a]/15 transition-transform duration-300 group-hover:scale-125" />
          <div className="flex items-center gap-2 relative">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#e5486a] text-white shadow-sm">
              <Plane className="h-4 w-4" />
            </span>
            <span className="text-[12.5px] font-semibold text-[#d43c5e]">Coming up</span>
          </div>
          <div className="mt-3 relative w-full">
            <div className="flex items-baseline gap-1.5 text-[var(--dl-ink)]">
              <span className="dl-font-display text-[30px] leading-none">
                {nextTrip ? `${nextTrip.daysAway}d` : "–"}
              </span>
              <span className="text-[12px] text-[var(--dl-ink-2)]">
                {nextTrip ? `to ${nextTrip.title.replace(/ trip$/i, "")}` : "no trip planned"}
              </span>
            </div>
            <div className="mt-1 text-[11px] text-[var(--dl-ink-2)] truncate">
              {nextBirthday
                ? `🎂 ${nextBirthday.name} ${nextBirthday.daysLeft === 0 ? "today" : `in ${nextBirthday.daysLeft}d`}`
                : "No birthdays added"}
            </div>
            <div className="mt-2.5 h-1.5 w-full rounded-full bg-white/70 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#e5486a]"
                style={{
                  // fills over the four weeks before the trip
                  width: `${nextTrip ? Math.min(100, Math.max(0, ((28 - nextTrip.daysAway) / 28) * 100)) : 0}%`,
                }}
              />
            </div>
          </div>
        </button>
      </section>

      {/* Your day Timeline Card */}
      <section id="today-timeline" className="dl-card p-5 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="dl-wiggle flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-[var(--dl-primary-soft)] text-[var(--dl-primary)]">
              <CalendarRange className="h-[18px] w-[18px]" />
            </span>
            <div>
              <h2 className="dl-font-display text-[22px] leading-[1.1] tracking-[-0.015em] text-[var(--dl-ink)]">Your day</h2>
              <p className="mt-0.5 text-[13px] text-[var(--dl-ink-2)]">
                {state.blocks.length} {state.blocks.length === 1 ? "block" : "blocks"} ·{" "}
                {events.length > 0 && `${events.length} ${events.length === 1 ? "event" : "events"} · `}
                {formatDuration(plannedMin)} planned ·{" "}
                {day.current ? (
                  <>
                    now:{" "}
                    <strong className="font-semibold text-[var(--dl-ink)]">{day.current.title}</strong>
                  </>
                ) : day.next ? (
                  <>
                    next:{" "}
                    <strong className="font-semibold text-[var(--dl-ink)]">{day.next.title}</strong>{" "}
                    in {formatDuration(day.next.startMin - liveNowMin)}
                  </>
                ) : (
                  "nothing left today"
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {state.blocks.length > 0 && (
              <div className="dl-chip dl-chip-grey">
                <GripHorizontal className="h-3 w-3" />
                <span className="pointer-coarse:hidden">Drag to move · tap to open</span>
                <span className="hidden pointer-coarse:inline">Hold to move · tap to open</span>
              </div>
            )}
            <button
              type="button"
              onClick={() => setQuickAddOpen(true)}
              className="dl-btn-ghost inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[12px] font-semibold"
            >
              <Plus className="h-3 w-3" />
              Add to today
            </button>
            <button
              type="button"
              onClick={() => setEditing({ kind: "block" })}
              className="dl-btn-ghost inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[12px] font-semibold"
            >
              <CalendarClock className="h-3 w-3" />
              Add a time block
            </button>
          </div>
        </div>

        {plan.length === 0 && (
          <p className="mt-4 rounded-2xl border border-dashed border-[var(--dl-line)] bg-[var(--dl-surface-2)]/50 p-4 text-center text-[13px] text-[var(--dl-ink-3)]">
            Nothing planned yet. Add something with a time, such as &ldquo;Deep work at {nextHour % 12 || 12}
            {nextHour < 12 ? "am" : "pm"}&rdquo;.
          </p>
        )}

        <DayTimeline
          blocks={state.blocks}
          events={events}
          nowMin={liveNowMin}
          nowLabel={formatTimeHHMM(now)}
          currentId={day.current?.id}
          onMove={moveBlock}
          onOpen={setSelectedBlockId}
          onOpenEvent={() => setActiveView("calendar")}
        />

        <BusyHours blocks={plan} nowMin={liveNowMin} />

        {/* Bottom 4 summary cards */}
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            { label: "Planned", value: formatDuration(plannedMin), tone: "blue" },
            { label: "Free time", value: formatDuration(freeMin), tone: "green" },
            { label: "Done so far", value: formatDuration(day.doneMin), tone: "violet" },
            {
              label: "Left today",
              value: `${day.ahead.length} ${events.length > 0 ? "thing" : "block"}${day.ahead.length === 1 ? "" : "s"}`,
              tone: "coral",
            },
          ].map((s) => (
            <div
              key={s.label}
              className="rounded-2xl p-3"
              style={{ background: `var(--dl-soft-${s.tone})` }}
            >
              <div className="text-[11.5px] font-semibold" style={{ color: `var(--dl-tone-${s.tone})` }}>
                {s.label}
              </div>
              <div className="dl-font-display text-[24px] leading-none text-[var(--dl-ink)] mt-0.5">
                {s.value}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Today's list + Focus timer */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Today's list */}
        <div data-rows className="dl-card p-5 md:p-6 lg:col-span-6 flex flex-col">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--dl-soft-violet)] text-[var(--dl-tone-violet)]">
                <ListChecks className="h-[18px] w-[18px]" />
              </span>
              <div>
                <h2 id="today-list" tabIndex={-1} className="dl-label outline-none">Today&apos;s list</h2>
                <p className="text-[12px] text-[var(--dl-ink-2)]">
                  {doneTasksCount} of {tasksCount} done
                  {workLeft > 0 && ` · about ${formatDuration(workLeft)} of work left`}
                </p>
              </div>
            </div>
            <span className="text-[13px] font-bold text-[var(--dl-ink)] tabular-nums">
              {tasksPct}%
            </span>
          </div>

          <div className="mt-4 h-1.5 w-full rounded-full bg-[var(--dl-track)] overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${tasksPct}%`, background: "var(--dl-ai)" }}
            />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newTask.trim()) return;
              addTask(newTask);
              setNewTask("");
            }}
            className="mt-4 flex items-center gap-2"
          >
            <input
              type="text"
              aria-label="New task"
              placeholder="Add a task and press Enter…"
              value={newTask}
              onChange={(e) => setNewTask(e.target.value)}
              className="dl-input flex-1"
            />
            <button
              type="submit"
              className="dl-btn-ghost h-10 shrink-0 rounded-full px-4 text-[13px] font-semibold cursor-pointer"
            >
              Add
            </button>
          </form>

          {/* Top Three */}
          <div className="mt-5 flex items-center justify-between">
            <span className="dl-eyebrow">TOP THREE</span>
            <span className="text-[11px] text-[var(--dl-ink-3)]">★ star to promote</span>
          </div>
          <div className="mt-2 divide-y divide-[var(--dl-line)]">
            {topThree.map((task, idx) => (
              <div key={task.id} className="py-3 dl-row">
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    aria-label={`Toggle ${task.title}`}
                    data-on={task.done}
                    onClick={(e) => {
                      toggleTask(task.id);
                      if (!task.done) triggerBurst(e, "Done! ✨", 760);
                    }}
                    className="dl-check mt-0.5"
                  >
                    {task.done && <Check className="h-3 w-3" strokeWidth={3} />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-[13.5px] font-medium ${
                        task.done ? "line-through text-[var(--dl-ink-3)]" : "text-[var(--dl-ink)]"
                      }`}
                    >
                      <span className="mr-1.5 text-[var(--dl-ink-3)] font-normal">{idx + 1}.</span>
                      <EditTitle title={task.title} onEdit={() => setEditing({ kind: "task", id: task.id })} />
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--dl-ink-3)]">
                      <span className="inline-flex items-center gap-1">
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{
                            background:
                              task.category === "Work"
                                ? "#3451e8"
                                : task.category === "Money"
                                ? "#d48a00"
                                : "#e5486a",
                          }}
                        />
                        {task.category}
                      </span>
                      <span>{task.duration}</span>
                      {task.subtasks && (
                        <span>
                          ≡ {task.subtasks.filter((s) => s.done).length}/{task.subtasks.length}
                        </span>
                      )}
                      {task.note && <span>· note</span>}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleStarTask(task.id)}
                    aria-label="Unstar task"
                    className="text-[#f5b400] hover:scale-110 transition-transform cursor-pointer p-1"
                  >
                    <Star className="h-4 w-4 fill-current" />
                  </button>
                  {(Boolean(task.subtasks?.length) || task.note) && (
                    <button
                      type="button"
                      aria-label={`Details of ${task.title}`}
                      aria-expanded={expandedTask === task.id}
                      onClick={() => setExpandedTask(expandedTask === task.id ? null : task.id)}
                      className="text-[var(--dl-ink-3)] hover:text-[var(--dl-ink)] p-1 cursor-pointer"
                    >
                      <ChevronDown
                        className={`h-4 w-4 transition-transform ${
                          expandedTask === task.id ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                  )}
                  <DeleteButton name={task.title} last={listTitle} onDelete={() => deleteTask(task.id)} />
                </div>
                {expandedTask === task.id && (Boolean(task.subtasks?.length) || task.note) && (
                  <div className="mt-2.5 ml-8 space-y-1.5 rounded-xl bg-[var(--dl-surface-2)] p-2.5">
                    {task.note && <p className="text-[12px] text-[var(--dl-ink-2)]">{task.note}</p>}
                    {task.subtasks?.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => toggleSubtask(task.id, st.id)}
                        className="flex w-full items-center gap-2 text-left text-[12px] text-[var(--dl-ink-2)] cursor-pointer"
                      >
                        <span
                          className={`h-3.5 w-3.5 rounded flex items-center justify-center border ${
                            st.done
                              ? "bg-[var(--dl-mint)] border-[var(--dl-mint)] text-white"
                              : "border-[var(--dl-line-2)]"
                          }`}
                        >
                          {st.done && <Check className="h-2.5 w-2.5" />}
                        </span>
                        <span className={st.done ? "line-through opacity-60" : ""}>{st.text}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Later Today */}
          <div className="mt-4 dl-eyebrow">LATER TODAY</div>
          <div className="mt-1 divide-y divide-[var(--dl-line)]">
            {laterToday.map((task) => (
              <div key={task.id} className="flex items-start gap-3 py-3 dl-row">
                <button
                  type="button"
                  aria-label={`Toggle ${task.title}`}
                  data-on={task.done}
                  onClick={() => toggleTask(task.id)}
                  className="dl-check mt-0.5"
                >
                  {task.done && <Check className="h-3 w-3" strokeWidth={3} />}
                </button>
                <div className="min-w-0 flex-1">
                  <div
                    className={`text-[13.5px] font-medium ${
                      task.done ? "line-through text-[var(--dl-ink-3)]" : "text-[var(--dl-ink)]"
                    }`}
                  >
                    <EditTitle title={task.title} onEdit={() => setEditing({ kind: "task", id: task.id })} />
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[var(--dl-ink-3)]">
                    <span className="inline-flex items-center gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#e5486a]" />
                      {task.category}
                    </span>
                    <span>{task.duration}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => toggleStarTask(task.id)}
                  aria-label="Promote to top three"
                  className="text-[var(--dl-line-2)] hover:text-[#f5b400] p-1 cursor-pointer"
                >
                  <Star className="h-4 w-4" />
                </button>
                <DeleteButton name={task.title} last={listTitle} onDelete={() => deleteTask(task.id)} />
              </div>
            ))}
            {calendarTasks.map((task) => (
              <div key={task.id} className="flex items-start gap-3 py-3 dl-row">
                <button
                  type="button"
                  aria-label={`Toggle ${task.title}`}
                  data-on={Boolean(task.done)}
                  onClick={() => {
                    // A missed one that is ticked now was finished today
                    if (task.date < todayKey) moveCalendarEvent(task.id, todayKey);
                    toggleCalendarEvent(task.id);
                  }}
                  className="dl-check mt-0.5"
                >
                  {task.done && <Check className="h-3 w-3" strokeWidth={3} />}
                </button>
                <div className="min-w-0 flex-1">
                  <div
                    className={`text-[13.5px] font-medium ${
                      task.done ? "line-through text-[var(--dl-ink-3)]" : "text-[var(--dl-ink)]"
                    }`}
                  >
                    <EditTitle title={task.title} onEdit={() => setEditing({ kind: "event", id: task.id })} />
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[var(--dl-ink-3)]">
                    <span className="inline-flex items-center gap-1">
                      <span className="h-1.5 w-1.5 rounded-full" style={{ background: `var(--dl-tone-${task.tone})` }} />
                      {task.category}
                    </span>
                    <span>{task.date < todayKey ? `since ${formatDayMonth(task.date)}` : (task.time ?? "Calendar")}</span>
                  </div>
                </div>
                <DeleteButton name={task.title} last={listTitle} onDelete={() => deleteCalendarEvent(task.id)} />
              </div>
            ))}
          </div>
        </div>

        {/* Focus Timer */}
        <div id="today-focus" className="dl-card p-5 md:p-6 lg:col-span-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--dl-soft-green)] text-[var(--dl-mint)]">
                <Timer className="h-[18px] w-[18px]" />
              </span>
              <div>
                <h2 className="dl-label">Focus timer</h2>
                <p className="text-[12px] text-[var(--dl-ink-2)]">
                  {state.focusSessionsDone} of {state.focusSessionsTotal} sessions ·{" "}
                  {state.focusMinutesToday}m today
                </p>
              </div>
            </div>

            {/* Segmented Mode Pill */}
            <div className="mt-4 grid grid-cols-2 rounded-full bg-[var(--dl-surface-2)] p-1 border border-[var(--dl-line)]">
              {[25, 50].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => resetFocusTimer(m as 25 | 50)}
                  className={`rounded-full py-2 text-[12.5px] font-semibold transition-all cursor-pointer ${
                    mode === m
                      ? "bg-[var(--dl-raised)] text-[var(--dl-ink)] shadow-sm"
                      : "text-[var(--dl-ink-2)] hover:text-[var(--dl-ink)]"
                  }`}
                >
                  {m === 25 ? "25 min sprint" : "50 min deep"}
                </button>
              ))}
            </div>

            <FocusDial mode={mode} endsAt={endsAt} pausedSeconds={state.focusTimer.secondsLeft} />
          </div>

          <div className="space-y-4">
            <div>
              <div className="dl-eyebrow mb-2">WORKING ON</div>
              <select
                aria-label="Task to focus on"
                value={focusTaskId}
                onChange={(e) => setPickedTaskId(e.target.value)}
                className="dl-input cursor-pointer"
              >
                {state.tasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.starred ? "★ " : ""}
                    {t.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex gap-1.5">
              {Array.from({ length: state.focusSessionsTotal }).map((_, i) => (
                <div
                  key={i}
                  className="h-1.5 flex-1 rounded-full transition-colors"
                  style={{
                    background:
                      i < state.focusSessionsDone ? "var(--dl-mint)" : "var(--dl-track)",
                  }}
                />
              ))}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  running ? pauseFocusTimer() : startFocusTimer(focusTaskId || null)
                }
                className="flex flex-1 h-11 items-center justify-center gap-2 rounded-full text-[13.5px] font-semibold text-white shadow-md transition-transform hover:scale-[1.01] active:scale-[0.98] cursor-pointer"
                style={{ background: "var(--dl-mint)" }}
              >
                {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                {running ? "Pause session" : "Start session"}
              </button>
              <button
                type="button"
                aria-label="Reset timer"
                onClick={() => resetFocusTimer()}
                className="dl-btn-ghost flex h-11 w-11 items-center justify-center rounded-full cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Needs attention + Habits */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <NeedsAttention key={todayKey} />

        {/* Habits */}
        <div id="today-habits" className="dl-card p-5 md:p-6 lg:col-span-7">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--dl-soft-coral)] text-[var(--dl-coral)]">
                <Flame className="h-[18px] w-[18px]" />
              </span>
              <div>
                <h2 className="dl-label">Habits</h2>
                <p className="text-[12px] text-[var(--dl-ink-2)]">
                  {habitsDoneCount} of {state.habits.length} done today · tap a habit to tick it
                </p>
              </div>
            </div>
            <span className="text-[13px] font-bold text-[var(--dl-ink)] tabular-nums">
              {habitsDoneCount}/{state.habits.length}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {state.habits.map((h) => {
              const Icon =
                h.icon === "water"
                  ? Droplets
                  : h.icon === "read"
                  ? BookOpen
                  : h.icon === "move"
                  ? Footprints
                  : h.icon === "breathe"
                  ? Wind
                  : h.icon === "sleep"
                  ? Moon
                  : Plus;
              const hex = TONE_HEX[h.tone];
              const dayLetters = ["M", "T", "W", "T", "F", "S", "S"];
              const isDoneToday = Boolean(h.days[todayIdx] || h.doneToday);
              const isLastClicked = lastHabitId === h.id;
              return (
                <motion.div
                  key={h.id}
                  whileTap={{ scale: 0.985 }}
                  onClick={(e) => {
                    const nextOn = !isDoneToday;
                    toggleHabitToday(h.id);
                    setLastHabitId(h.id);
                    if (nextOn) triggerBurst(e, `🔥 ${h.streak + 1}d streak!`, 780);
                  }}
                  className={`rounded-2xl border p-3.5 transition-all cursor-pointer ${
                    isLastClicked ? "ring-2 ring-[var(--dl-primary)] ring-offset-2 ring-offset-[var(--dl-surface)]" : "hover:shadow-sm"
                  }`}
                  style={{
                    background: isDoneToday
                      ? `var(--dl-soft-${h.tone})`
                      : "var(--dl-surface)",
                    borderColor: isDoneToday
                      ? `color-mix(in srgb, ${hex} 45%, transparent)`
                      : "var(--dl-line)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors"
                        style={{
                          background: isDoneToday ? hex : `var(--dl-soft-${h.tone})`,
                          color: isDoneToday ? "#ffffff" : hex,
                        }}
                      >
                        {isDoneToday ? <Check className="h-4 w-4" strokeWidth={3} /> : <Icon className="h-4 w-4" />}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[var(--dl-ink)] truncate">
                          {h.name}
                        </div>
                        <div className="text-[11px] text-[var(--dl-ink-3)] truncate">{h.target}</div>
                      </div>
                    </div>
                    <span
                      className="text-[11.5px] font-semibold shrink-0"
                      style={{ color: isDoneToday ? hex : "var(--dl-ink-2)" }}
                    >
                      {h.isNew ? "New" : `🔥 ${h.streak}d`}
                    </span>
                  </div>
                  <div className="mt-3 flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                    {dayLetters.map((letter, idx) => {
                      const on = h.days[idx];
                      const date = weekDates[idx];
                      return (
                        <button
                          key={idx}
                          type="button"
                          aria-label={`${h.name}, ${formatWeekday(date)} ${formatDayMonth(date)}`}
                          aria-pressed={on}
                          disabled={idx > todayIdx}
                          onClick={() => toggleHabitDay(h.id, idx)}
                          className={`flex h-5 flex-1 items-center justify-center rounded-full text-[9.5px] font-bold transition-all cursor-pointer disabled:cursor-default ${
                            idx === todayIdx && !on
                              ? "border-[1.5px] text-[var(--dl-ink)]"
                              : on
                              ? "text-white"
                              : "bg-[var(--dl-track)] text-[var(--dl-ink-3)]"
                          }`}
                          style={
                            on
                              ? { background: hex }
                              : idx === todayIdx
                              ? { borderColor: hex, color: hex }
                              : undefined
                          }
                        >
                          {letter}
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* How are you today? + This week */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Mood */}
        <div
          data-testid="mood-card"
          className="dl-card relative isolate overflow-hidden p-5 md:p-6 lg:col-span-5 flex flex-col justify-between"
          style={
            moodColor
              ? { borderColor: `color-mix(in srgb, ${moodColor} 45%, var(--dl-line))` }
              : undefined
          }
        >
          <div>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--dl-soft-coral)] text-[var(--dl-coral)]">
                  <Smile className="h-[18px] w-[18px]" />
                </span>
                <div>
                  <h2 className="dl-label">How are you today?</h2>
                  <p className="text-[12px] text-[var(--dl-ink-2)]">
                    <span key={state.todayMood ?? "none"} className="anim-in block">
                      {state.todayMood !== null
                        ? MOOD_TIPS[state.todayMood]
                        : "One tap. It shapes the tip you get back."}
                    </span>
                  </p>
                </div>
              </div>
              <a
                href="#journal"
                onClick={(e) => {
                  e.preventDefault();
                  setActiveView("journal");
                }}
                className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-[var(--dl-line)] px-2.5 py-1 text-[11px] font-semibold text-[var(--dl-ink-2)] hover:text-[var(--dl-ink)]"
              >
                Journal
                <ArrowUpRight className="h-3 w-3" />
              </a>
            </div>

            <div className="mt-5 grid grid-cols-5 gap-1.5 rounded-2xl bg-[var(--dl-surface-2)] p-1.5">
              {[
                { label: "Rough", color: "#e5486a", bars: 1 },
                { label: "Low", color: "#f08c4a", bars: 2 },
                { label: "Okay", color: "#ffc53d", bars: 3 },
                { label: "Good", color: "#3451e8", bars: 4 },
                { label: "Great", color: "#0e9f6e", bars: 5 },
              ].map((m, i) => {
                const selected = state.todayMood === i;
                return (
                  <button
                    key={m.label}
                    type="button"
                    onClick={(e) => {
                      setMood(i);
                      triggerBurst(e, m.label, 520 + i * 75);
                    }}
                    className="relative flex flex-col items-center gap-1.5 rounded-xl py-2.5 px-1 transition-colors cursor-pointer"
                  >
                    {selected && (
                      <motion.span
                        layoutId="dl-mood-pill"
                        transition={{ type: "spring", stiffness: 380, damping: 28 }}
                        className="absolute inset-0 rounded-xl bg-[var(--dl-surface)] shadow-sm border border-[var(--dl-line)]"
                      />
                    )}
                    <div className="relative flex items-end gap-[2px] h-4">
                      {[1, 2, 3, 4, 5].map((b) => (
                        <span
                          key={b}
                          className="w-[3px] rounded-full"
                          style={{
                            height: `${b * 3}px`,
                            background: b <= m.bars ? m.color : "var(--dl-line)",
                          }}
                        />
                      ))}
                    </div>
                    <span
                      className={`relative text-[11px] font-semibold ${
                        selected ? "text-[var(--dl-ink)]" : "text-[var(--dl-ink-3)]"
                      }`}
                    >
                      {m.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-6">
            <div className="dl-eyebrow mb-2.5">LAST SEVEN DAYS</div>
            <div className="grid grid-cols-7 gap-2">
              {Array.from({ length: 7 }, (_, i) => {
                const key = addDays(todayKey, i - 6);
                const isToday = i === 6;
                const d = isToday ? "Today" : WEEKDAY_SHORT[weekdayIndex(key)];
                const mood = isToday ? state.todayMood : recordFor(state, key)?.mood ?? null;
                return (
                  <div key={key} className="flex flex-col items-center gap-1.5">
                    <div className="w-full h-14 rounded-xl bg-[var(--dl-surface-2)] flex items-end overflow-hidden">
                      {mood !== null && (
                        <motion.div
                          initial={{ height: 0 }}
                          animate={{ height: `${24 + mood * 18}%` }}
                          transition={{ type: "spring", stiffness: 280, damping: 26 }}
                          className="w-full rounded-xl transition-colors duration-500"
                          style={{ backgroundColor: MOOD_COLORS[mood] }}
                        />
                      )}
                    </div>
                    <span
                      className={`text-[10.5px] ${
                        isToday ? "font-bold text-[var(--dl-primary)]" : "text-[var(--dl-ink-3)]"
                      }`}
                    >
                      {d}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Mood tint: gradients can't transition, so fade a flat colour behind a gradient mask */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 transition-[background-color,opacity] duration-500"
            style={{
              backgroundColor: moodColor ?? "transparent",
              opacity: moodColor ? 0.16 : 0,
              maskImage: "linear-gradient(160deg, #000 0%, transparent 78%)",
              WebkitMaskImage: "linear-gradient(160deg, #000 0%, transparent 78%)",
            }}
          />
        </div>

        {/* This week focus */}
        <div className="dl-card p-5 md:p-6 lg:col-span-7 flex flex-col justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--dl-soft-sky)] text-[var(--dl-sky)]">
              <Calendar className="h-[18px] w-[18px]" />
            </span>
            <div>
              <h2 className="dl-label">This week</h2>
              <p className="text-[12px] text-[var(--dl-ink-2)]">
                {weekFocusTotal.toFixed(1)}h of focus · {(weekFocusTotal / daysSoFar).toFixed(1)}h a day
              </p>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-7 gap-3 items-end h-[180px]">
            {weekFocus.map((bar) => {
              const hPct = Math.min(100, (bar.hours / 5) * 100);
              return (
                <div key={bar.day} className="flex flex-col items-center h-full justify-end gap-2">
                  <div className="w-full flex-1 rounded-2xl bg-[var(--dl-surface-2)] flex items-end overflow-hidden">
                    <div
                      className="dl-bar-rise w-full rounded-2xl transition-all duration-700"
                      style={{
                        height: `${hPct}%`,
                        background: bar.active ? "#3451e8" : "#80c1f7",
                      }}
                    />
                  </div>
                  <div className="text-center">
                    <div
                      className={`text-[11px] font-medium ${
                        bar.active ? "text-[var(--dl-primary)] font-bold" : "text-[var(--dl-ink-3)]"
                      }`}
                    >
                      {bar.day}
                    </div>
                    <div
                      className={`mt-1 mx-auto flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold ${
                        bar.active
                          ? "bg-[var(--dl-primary)] text-white"
                          : "text-[var(--dl-ink)]"
                      }`}
                    >
                      {bar.date}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
