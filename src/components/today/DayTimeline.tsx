"use client";

import React, { useEffect, useRef, useState } from "react";
import { ListChecks, Maximize2 } from "lucide-react";
import { announce } from "@/components/shared/announce";
import { DAY_START_MIN, formatClock } from "@/lib/schedule";
import type { ScheduleBlock, ToneKey } from "@/lib/types";

// The timeline and busy-hours chart both span 06:00–24:00
export const TRACK_HOURS = 18;
const TRACK_MIN = TRACK_HOURS * 60;
const SNAP_MIN = 15;
const DRAG_THRESHOLD_PX = 5;
// Touch: a swipe scrolls, a short still press picks the block up
const HOLD_MS = 250;
const HOLD_TOLERANCE_PX = 8;

// Timeline geometry, in pixels
const HOUR_PX = 110;
const LANE_TOP = 30;
const BLOCK_H = 56;
const LANE_GAP = 8;
// Narrow blocks still need to be readable and tappable
const MIN_BLOCK_PX = 74;
const MIN_BLOCK_MIN = 45;

// The timeline's own, richer version of each tone
export const DAY_GRADIENT: Record<ToneKey, string> = {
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
  // Blocks pop in once: a later reorder of the DOM must not play it again
  const [entering, setEntering] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setEntering(false), 1200);
    return () => window.clearTimeout(timer);
  }, []);
  const popDelay = (i: number) => (entering ? { animationDelay: `${180 + Math.min(i, 8) * 45}ms` } : undefined);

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

        {blocks.map((b, index) => {
          const drag = dragPreview?.id === b.id ? dragPreview : null;
          const isNow = b.id === currentId;
          const lane = laneById[b.id] ?? 0;
          const topPx = LANE_TOP + lane * LANE_STRIDE;
          const width = `max(${MIN_BLOCK_PX}px, calc(${pct(b.durationMin)} - 4px))`;
          const wide = b.durationMin >= 75;
          // How much of the block happening now is behind us
          const elapsed = isNow ? Math.min(1, Math.max(0, (nowMin - b.startMin) / b.durationMin)) : 0;
          // A narrow block has no room for the count beside a two-line title
          const countBelow = isNow && !wide && b.subtasksDone !== undefined;
          return (
            <React.Fragment key={b.id}>
              {drag && (
                <div
                  aria-hidden="true"
                  data-testid="drop-slot"
                  className="pointer-events-none absolute h-[62px] rounded-[17px] border-2 border-dashed border-[var(--dl-primary)] bg-[var(--dl-primary-soft)]"
                  style={{
                    top: `${topPx - 3}px`,
                    left: `calc(${pct(drag.previewStart - DAY_START_MIN)} - 3px)`,
                    width: `calc(${width} + 6px)`,
                    transition: "top 0.3s cubic-bezier(0.22, 1, 0.36, 1)",
                  }}
                />
              )}
              <div
                className={`absolute h-[56px] ${drag ? "z-30" : ""}`}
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
                  aria-label={`${b.title}, ${formatClock(b.startMin)} to ${formatClock(b.startMin + b.durationMin)}${isNow ? ", happening now" : ""}. Left and right arrow keys move it`}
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
                  className={`dl-block group relative h-full w-full overflow-hidden rounded-[14px] text-left text-white select-none touch-manipulation [-webkit-touch-callout:none] transition-[scale,opacity,box-shadow] duration-150 ${
                    entering ? "dl-block-pop" : ""
                  } ${
                    drag
                      ? "cursor-grabbing scale-[1.03] opacity-75 shadow-[0_18px_30px_-14px_rgba(14,21,48,0.55)]"
                      : "cursor-grab"
                  }`}
                  style={{
                    ...popDelay(index),
                    // The block happening now is ringed in its own colour
                    ...(isNow && !drag
                      ? { boxShadow: `0 0 0 2px var(--dl-surface), 0 0 0 4px var(--dl-tone-${b.tone})` }
                      : {}),
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="dl-block-fill pointer-events-none absolute inset-0 overflow-hidden rounded-[14px]"
                    style={{ background: DAY_GRADIENT[b.tone] }}
                  >
                    {isNow && (
                      <span
                        data-testid="block-elapsed"
                        className="absolute inset-0 origin-left bg-white/25"
                        style={{ transform: `scaleX(${elapsed})` }}
                      />
                    )}
                  </span>
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-white/25 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                  >
                    <Maximize2 className="h-3 w-3" />
                  </span>
                  <div className="dl-block-text relative px-3 py-[9px]">
                    <p
                      className={`font-semibold leading-4 ${isNow && wide ? "pr-11" : "pr-5"} ${
                        wide ? "truncate text-[13px]" : countBelow ? "truncate text-[12px]" : "line-clamp-2 text-[12px]"
                      }`}
                    >
                      {b.title}
                    </p>
                    {wide && (
                      <p className="mt-0.5 truncate text-[11.5px] leading-4 text-white/80">
                        {formatClock(b.startMin)}–{formatClock(b.startMin + b.durationMin)}
                        {isNow && b.subtasksDone !== undefined && ` · ${b.subtasksDone}/${b.subtasksTotal}`} · {b.subtitle}
                      </p>
                    )}
                  </div>
                  {countBelow && (
                    <span className="absolute bottom-1.5 left-3 flex items-center gap-1 text-[10.5px] font-semibold text-white/85 tabular-nums">
                      <ListChecks aria-hidden="true" className="h-3 w-3" />
                      {b.subtasksDone}/{b.subtasksTotal}
                    </span>
                  )}
                  {/* Top right, clear of the detail line; a narrow block is marked by its ring and fill */}
                  {isNow && wide && (
                    <span className="absolute top-[9px] right-2 rounded-full bg-white/30 px-1.5 text-[9.5px] leading-4 font-bold tracking-wider uppercase transition-opacity group-hover:opacity-0 group-focus-visible:opacity-0">
                      Now
                    </span>
                  )}
                </div>
              </div>
            </React.Fragment>
          );
        })}

        {events.map((e, index) => (
          <button
            key={e.id}
            type="button"
            onClick={onOpenEvent}
            aria-label={`${e.title}, ${formatClock(e.startMin)}, from the Calendar`}
            title={`${e.title} (${formatClock(e.startMin)}) · Tap to open the Calendar`}
            className={`absolute h-[56px] cursor-pointer overflow-hidden rounded-[14px] border px-3 py-1.5 text-left ${
              entering ? "dl-block-pop" : ""
            } ${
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
              ...popDelay(blocks.length + index),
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
