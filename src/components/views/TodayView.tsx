"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowUpRight,
  Bell,
  BookOpen,
  Cake,
  Calendar,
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
} from "@/lib/schedule";
import { TONE_GRADIENT, TONE_HEX, WEEKLY_FOCUS_HOURS } from "@/lib/seed";
import { formatTimeHHMM, usePlanner } from "@/lib/store";
import { ScheduleBlock, ToneKey, ViewId } from "@/lib/types";
import { HeroScene } from "./HeroScene";
import { triggerBurst } from "@/components/shared/ConfettiBurst";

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

interface DragPreview {
  id: string;
  startX: number; // pointer x relative to the track, so scrolling mid-drag stays accurate
  origStart: number;
  previewStart: number;
  moved: boolean;
}

/**
 * The dragged block follows the pointer through a direct DOM transform (no React
 * render per pixel). Local state only changes when the snapped 15-minute slot
 * changes, and the planner store is written once, on drop.
 */
function DayTimeline({
  blocks,
  nowMin,
  nowLabel,
  currentId,
  onMove,
  onOpen,
}: {
  blocks: ScheduleBlock[];
  nowMin: number;
  nowLabel: string;
  currentId?: string;
  onMove: (id: string, startMin: number) => void;
  onOpen: (id: string) => void;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ preview: DragPreview; el: HTMLElement } | null>(null);
  const [dragPreview, setDragPreview] = useState<DragPreview | null>(null);

  // Open with the current time in view rather than always at 06:00
  useEffect(() => {
    const scroller = scrollerRef.current;
    const track = trackRef.current;
    if (!scroller || !track) return;
    const d = new Date();
    const min = d.getHours() * 60 + d.getMinutes() - DAY_START_MIN;
    scroller.scrollLeft = (min / TRACK_MIN) * track.offsetWidth - scroller.clientWidth / 3;
  }, []);

  const pct = (min: number) => `${(min / TRACK_MIN) * 100}%`;

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>, b: ScheduleBlock) => {
    const track = trackRef.current;
    const el = e.currentTarget.parentElement;
    if (e.button !== 0 || dragRef.current || !track || !el) return;
    dragRef.current = {
      el,
      preview: {
        id: b.id,
        startX: e.clientX - track.getBoundingClientRect().left,
        origStart: b.startMin,
        previewStart: b.startMin,
        moved: false,
      },
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>, b: ScheduleBlock) => {
    const drag = dragRef.current;
    const track = trackRef.current;
    if (!drag || drag.preview.id !== b.id || !track) return;
    const rect = track.getBoundingClientRect();
    const dx = e.clientX - rect.left - drag.preview.startX;
    if (!drag.preview.moved && Math.abs(dx) <= DRAG_THRESHOLD_PX) return;

    const latest = Math.floor((DAY_END_MIN - b.durationMin) / SNAP_MIN) * SNAP_MIN;
    const clamp = (min: number) => Math.max(DAY_START_MIN, Math.min(latest, min));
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
    const { id, moved, previewStart, origStart } = drag.preview;
    if (!moved) onOpen(id);
    else if (previewStart !== origStart) onMove(id, previewStart);
  };

  // Compute non-overlapping vertical lanes (accounts for visual min-width ~62m
  // and live drag preview so colliding blocks glide smoothly down as you drag).
  const LANE_TOP_BASE = 34;
  const LANE_HEIGHT = 68;
  const LANE_GAP = 8;
  const LANE_STRIDE = LANE_HEIGHT + LANE_GAP;

  const laneById: Record<string, number> = {};
  const laneEnds: number[] = [];
  const laneOrder = [...blocks].sort((a, z) => {
    const as = dragPreview?.id === a.id ? dragPreview.previewStart : a.startMin;
    const zs = dragPreview?.id === z.id ? dragPreview.previewStart : z.startMin;
    if (as !== zs) return as - zs;
    return a.id.localeCompare(z.id);
  });
  for (const b of laneOrder) {
    const start = dragPreview?.id === b.id ? dragPreview.previewStart : b.startMin;
    const end = start + Math.max(b.durationMin, 62);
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
  const trackHeight = LANE_TOP_BASE + laneCount * LANE_HEIGHT + (laneCount - 1) * LANE_GAP + 16;

  return (
    <div ref={scrollerRef} className="dl-hscroll mt-5 overflow-x-auto pb-2">
      <div
        ref={trackRef}
        className="relative min-w-[1440px] pt-6 select-none"
        style={{
          height: `${trackHeight}px`,
          transition: "height 0.35s cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        {/* Hour tick lines & labels */}
        <div className="pointer-events-none absolute inset-0 flex justify-between text-[10.5px] text-[var(--dl-ink-3)] font-medium">
          {Array.from({ length: TRACK_HOURS }).map((_, i) => (
            <div key={i} className="relative flex flex-1 flex-col">
              <span>{String(i + 6).padStart(2, "0")}:00</span>
              <div className="mt-1 flex-1 border-l border-dashed border-[var(--dl-line)]/80" />
            </div>
          ))}
        </div>

        {blocks.map((b) => {
          const drag = dragPreview?.id === b.id ? dragPreview : null;
          const isNow = b.id === currentId;
          const lane = laneById[b.id] ?? 0;
          const topPx = LANE_TOP_BASE + lane * LANE_STRIDE;
          const width = `max(82px, ${pct(b.durationMin)})`;
          return (
            <React.Fragment key={b.id}>
              {drag && (
                <div
                  aria-hidden="true"
                  data-testid="drop-slot"
                  className="pointer-events-none absolute h-[74px] rounded-[18px] border-2 border-dashed border-[var(--dl-primary)] bg-[var(--dl-primary-soft)]"
                  style={{
                    top: `${topPx - 3}px`,
                    left: `calc(${pct(drag.previewStart - DAY_START_MIN)} - 3px)`,
                    width: `calc(${width} + 6px)`,
                    transition: "top 0.3s cubic-bezier(0.22, 1, 0.36, 1)",
                  }}
                />
              )}
              <div
                className={`absolute h-[68px] ${drag ? "z-30" : ""}`}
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
                  aria-label={`${b.title}, ${formatClock(b.startMin)} to ${formatClock(b.startMin + b.durationMin)}`}
                  title={`${b.title} (${formatClock(b.startMin)}–${formatClock(b.startMin + b.durationMin)}) · Drag to move or tap to open`}
                  onPointerDown={(e) => onPointerDown(e, b)}
                  onPointerMove={(e) => onPointerMove(e, b)}
                  onPointerUp={() => endDrag(true)}
                  onPointerCancel={() => endDrag(false)}
                  onLostPointerCapture={() => endDrag(false)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onOpen(b.id);
                    }
                  }}
                  className={`h-full w-full rounded-[16px] px-3 py-2 text-left text-white overflow-hidden touch-none ${
                    drag
                      ? "transition-none cursor-grabbing shadow-xl opacity-95"
                      : `cursor-grab shadow-md transition-[translate,box-shadow] hover:-translate-y-0.5 hover:shadow-lg ${
                          b.done ? "opacity-55" : ""
                        }`
                  } ${isNow ? "ring-2 ring-offset-2 ring-offset-[var(--dl-surface)] ring-[var(--dl-tone-violet)]" : ""}`}
                  style={{ background: TONE_GRADIENT[b.tone] }}
                >
                  <div className="text-[12px] font-semibold leading-tight line-clamp-2">
                    {b.title}
                  </div>
                  {b.durationMin >= 75 && (
                    <div className="mt-0.5 text-[10px] text-white/85 truncate">
                      {formatClock(b.startMin)}–{formatClock(b.startMin + b.durationMin)} · {b.subtitle}
                    </div>
                  )}
                  {isNow && (
                    <div className="mt-1 flex items-center justify-between text-[9.5px] font-bold">
                      <span className="opacity-90">
                        {b.subtasksDone !== undefined ? `${b.subtasksDone}/${b.subtasksTotal}` : ""}
                      </span>
                      <span className="rounded-full bg-white/25 px-1.5 py-0.5 uppercase tracking-wide">
                        NOW
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </React.Fragment>
          );
        })}

        {/* Current time indicator line synced live */}
        {nowMin >= DAY_START_MIN && (
          <div
            className="pointer-events-none absolute top-[18px] bottom-0 z-10 flex w-0 flex-col items-center"
            style={{ left: pct(nowMin - DAY_START_MIN) }}
          >
            <span
              suppressHydrationWarning
              className="rounded-full bg-[#e5486a] px-2 py-0.5 text-[9.5px] font-bold text-white shadow-sm -translate-y-1 tabular-nums"
            >
              {nowLabel}
            </span>
            <span className="w-[2px] flex-1 bg-[#e5486a]" />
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
    <div className="mt-4 rounded-2xl border border-[var(--dl-line)] bg-[var(--dl-surface-2)]/70 p-4">
      <div className="flex items-center justify-between mb-3">
        <span className="dl-eyebrow">BUSY HOURS</span>
        <span className="text-[11px] text-[var(--dl-ink-3)] tabular-nums">
          {hoveredHour
            ? `${formatClock(hoveredHour.hour * 60)} · ${hoveredHour.busy}m busy`
            : "Hover a bar"}
        </span>
      </div>
      <div className="grid grid-cols-18 gap-1.5" onMouseLeave={() => setHovered(null)}>
        {hours.map(({ hour, busy, tone }) => {
          const isCurrent = hour === currentHour;
          const isHovered = hour === hovered;
          return (
            <div
              key={hour}
              data-hour={hour}
              onMouseEnter={() => setHovered(hour)}
              className="cursor-pointer text-center"
            >
              <div
                className={`flex h-[52px] items-end overflow-hidden rounded-lg bg-[var(--dl-track)] transition-shadow duration-150 ${
                  isHovered
                    ? "ring-2 ring-[var(--dl-primary)]"
                    : isCurrent
                    ? "ring-2 ring-[var(--dl-coral)]"
                    : ""
                }`}
              >
                <div
                  className="w-full rounded-t-md transition-[height] duration-300"
                  style={{ height: `${(busy / 60) * 100}%`, background: TONE_GRADIENT[tone] }}
                />
              </div>
              <span
                className={`mt-1.5 block text-[10px] leading-[15px] ${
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

interface AttentionRow {
  id: string;
  title: string;
  sub: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: ToneKey;
  view: ViewId;
  done: boolean;
  action?: { label: string; run: (e: React.MouseEvent) => void };
}

function NeedsAttention() {
  const {
    state,
    waterPlant,
    payBill,
    toggleSharedListItem,
    callContact,
    setActiveView,
    showToast,
  } = usePlanner();
  const [expanded, setExpanded] = useState(false);

  const plantRow = (id: string): AttentionRow[] => {
    const plant = state.plants.find((p) => p.id === id);
    if (!plant) return [];
    const due = plant.daysUntilWater;
    const done = due > 0;
    const late = Math.abs(due);
    return [
      {
        id: plant.id,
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
      },
    ];
  };

  const billRow = (id: string): AttentionRow[] => {
    const bill = state.bills.find((b) => b.id === id);
    if (!bill) return [];
    return [
      {
        id: bill.id,
        title: `${bill.name} · $${bill.amount}`,
        sub: bill.paid ? "Paid" : bill.dueLabel,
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
      },
    ];
  };

  const chore = state.sharedLists.find((i) => i.id === "sl2");
  const ana = state.birthdays.find((b) => b.id === "bd1");
  const mum = state.contacts.find((c) => c.id === "c1");
  const trip = state.trips[0];
  const toPack = trip ? trip.packing.filter((p) => !p.done).length : 0;

  const main: AttentionRow[] = [
    ...plantRow("pl1"),
    ...plantRow("pl3"),
    ...billRow("bl1"),
    ...(chore
      ? [
          {
            id: chore.id,
            title: chore.text,
            sub: chore.done ? "Done" : "Your chore",
            icon: Wrench,
            tone: "violet" as const,
            view: "family" as const,
            done: chore.done,
            action: {
              label: "Done",
              run: (e: React.MouseEvent) => {
                toggleSharedListItem(chore.id);
                if (!chore.done) triggerBurst(e, "Done! ✨", 780);
              },
            },
          },
        ]
      : []),
    ...(ana
      ? [
          {
            id: ana.id,
            title: `${ana.name}'s birthday · turns ${ana.turns}`,
            sub: `In ${ana.daysLeft} days`,
            icon: Cake,
            tone: "pink" as const,
            view: "family" as const,
            done: false,
          },
        ]
      : []),
  ];

  // Behind the +N pill
  const more: AttentionRow[] = [
    ...(mum
      ? [
          {
            id: mum.id,
            title: `Call ${mum.name}`,
            sub: mum.daysSince === 0 ? "Caught up today" : `${mum.daysSince} days since you spoke`,
            icon: Phone,
            tone: "coral" as const,
            view: "family" as const,
            done: mum.daysSince === 0,
            action: {
              label: "Called",
              run: (e: React.MouseEvent) => {
                callContact(mum.id);
                triggerBurst(e, "Called! 💕", 760);
              },
            },
          },
        ]
      : []),
    ...(trip
      ? [
          {
            id: trip.id,
            title: `${trip.title}: ${toPack} to pack`,
            sub: `In ${trip.daysAway} days`,
            icon: Plane,
            tone: "sky" as const,
            view: "plans" as const,
            done: toPack === 0,
          },
        ]
      : []),
    ...billRow("bl2"),
  ];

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
                  onClick={row.action.run}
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

export function TodayView() {
  const {
    state,
    now,
    addWater,
    toggleTask,
    toggleStarTask,
    toggleSubtask,
    addTask,
    toggleHabitDay,
    toggleHabitToday,
    setMood,
    completeFocusSession,
    setActiveView,
    updateBookPage,
    moveBlock,
    setSelectedBlockId,
  } = usePlanner();

  const [newTask, setNewTask] = useState("");
  const [expandedTask, setExpandedTask] = useState<string | null>(null);
  const [lastHabitId, setLastHabitId] = useState<string | null>(null);

  const liveNowMin = now.getHours() * 60 + now.getMinutes();
  const day = getDayStatus(state.blocks, liveNowMin);
  const plannedMin = state.blocks.reduce((sum, b) => sum + b.durationMin, 0);
  const freeMin =
    DAY_END_MIN - DAY_START_MIN - coveredMinutes(state.blocks, DAY_START_MIN, DAY_END_MIN);
  const moodColor = state.todayMood !== null ? MOOD_COLORS[state.todayMood] : null;

  // Today's bar is the live focus total; the rest of the week is demo history
  const weekFocus = WEEKLY_FOCUS_HOURS.map((d) =>
    d.active ? { ...d, hours: state.focusMinutesToday / 60 } : d
  );
  const weekFocusTotal = weekFocus.reduce((sum, d) => sum + d.hours, 0);
  const daysSoFar = weekFocus.findIndex((d) => d.active) + 1;

  // Focus timer state
  const [mode, setMode] = useState<25 | 50>(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [focusTaskId, setFocusTaskId] = useState(state.tasks[0]?.id || "t1");

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          completeFocusSession();
          return mode * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [running, mode, completeFocusSession]);

  const switchMode = (m: 25 | 50) => {
    setMode(m);
    setRunning(false);
    setSecondsLeft(m * 60);
  };

  const totalSpentToday = state.expenses.reduce((s, e) => s + e.amount, 0);
  const leftToday = Math.max(0, state.dailyBudget - totalSpentToday);
  const currentBook = state.books.find((b) => b.status === "reading") || state.books[0];
  const bookPct = Math.round((currentBook.currentPage / currentBook.pages) * 100);
  const doneTasksCount = state.tasks.filter((t) => t.done).length;
  const tasksPct = Math.round((doneTasksCount / Math.max(1, state.tasks.length)) * 100);
  const habitsDoneCount = state.habits.filter((h) => h.days[5] || h.doneToday).length;

  const topThree = state.tasks.filter((t) => t.starred);
  const laterToday = state.tasks.filter((t) => !t.starred);

  const timerProgress = 1 - secondsLeft / (mode * 60);
  const totalTicks = 60;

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
              {Math.max(0, state.stepsGoal - state.steps).toLocaleString()} to your 8,000 goal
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
              <img
                src={currentBook.cover || "/covers/lantern-keeper.webp"}
                alt=""
                className="h-8 w-8 rounded-lg object-cover shadow-sm shrink-0"
              />
              <span className="text-[12.5px] font-semibold text-[#6a4de0] truncate">Reading</span>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                updateBookPage(currentBook.id, currentBook.currentPage + 10);
                triggerBurst(e, "+10 pages!", 700);
              }}
              className="rounded-full bg-[var(--dl-raised)] px-2 py-0.5 text-[11px] font-bold text-[#6a4de0] shadow-xs hover:scale-105 cursor-pointer shrink-0"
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
              <span className="dl-font-display text-[30px] leading-none">${Math.round(leftToday)}</span>
              <span className="text-[12px] text-[var(--dl-ink-2)]">of ${state.dailyBudget}</span>
            </div>
            <div className="mt-1 text-[11px] text-[var(--dl-ink-2)] truncate">
              Electricity due in 1d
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
              <span className="dl-font-display text-[30px] leading-none">15d</span>
              <span className="text-[12px] text-[var(--dl-ink-2)]">to Goa</span>
            </div>
            <div className="mt-1 text-[11px] text-[var(--dl-ink-2)] truncate">
              🎂 Ana in 3d
            </div>
            <div className="mt-2.5 h-1.5 w-full rounded-full bg-white/70 overflow-hidden">
              <div className="h-full w-[47%] rounded-full bg-[#e5486a]" />
            </div>
          </div>
        </button>
      </section>

      {/* Your day Timeline Card */}
      <section id="today-timeline" className="dl-card p-5 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--dl-primary-soft)] text-[var(--dl-primary)]">
              <Calendar className="h-[18px] w-[18px]" />
            </span>
            <div>
              <h2 className="dl-label">Your day</h2>
              <p className="text-[12px] text-[var(--dl-ink-2)]">
                {state.blocks.length} {state.blocks.length === 1 ? "block" : "blocks"} ·{" "}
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
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--dl-surface-2)] border border-[var(--dl-line)] px-3 py-1.5 text-[11.5px] font-medium text-[var(--dl-ink-2)]">
            <GripHorizontal className="h-3.5 w-3.5 text-[var(--dl-ink-3)]" />
            Drag to move · tap to open
          </div>
        </div>

        <DayTimeline
          blocks={state.blocks}
          nowMin={liveNowMin}
          nowLabel={formatTimeHHMM(now)}
          currentId={day.current?.id}
          onMove={moveBlock}
          onOpen={setSelectedBlockId}
        />

        <BusyHours blocks={state.blocks} nowMin={liveNowMin} />

        {/* Bottom 4 summary cards */}
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: "Planned", value: formatDuration(plannedMin), tone: "blue" },
            { label: "Free time", value: formatDuration(freeMin), tone: "green" },
            { label: "Done so far", value: formatDuration(day.doneMin), tone: "violet" },
            {
              label: "Left today",
              value: `${day.ahead.length} ${day.ahead.length === 1 ? "block" : "blocks"}`,
              tone: "coral",
            },
          ].map((s) => (
            <div
              key={s.label}
              className="rounded-2xl px-4 py-3"
              style={{ background: `var(--dl-soft-${s.tone})` }}
            >
              <div className="text-[11px] font-semibold" style={{ color: `var(--dl-tone-${s.tone})` }}>
                {s.label}
              </div>
              <div className="dl-font-display text-[24px] leading-tight text-[var(--dl-ink)] mt-0.5">
                {s.value}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Today's list + Focus timer */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Today's list */}
        <div className="dl-card p-5 md:p-6 lg:col-span-6 flex flex-col">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--dl-soft-violet)] text-[var(--dl-tone-violet)]">
                <ListChecks className="h-[18px] w-[18px]" />
              </span>
              <div>
                <h2 className="dl-label">Today&apos;s list</h2>
                <p className="text-[12px] text-[var(--dl-ink-2)]">
                  {doneTasksCount} of {state.tasks.length} done · about 2h 20m of work left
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
                      {task.title}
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
                  <button
                    type="button"
                    aria-label="Expand task"
                    onClick={() => setExpandedTask(expandedTask === task.id ? null : task.id)}
                    className="text-[var(--dl-ink-3)] hover:text-[var(--dl-ink)] p-1 cursor-pointer"
                  >
                    <ChevronDown
                      className={`h-4 w-4 transition-transform ${
                        expandedTask === task.id ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                </div>
                {expandedTask === task.id && task.subtasks && (
                  <div className="mt-2.5 ml-8 space-y-1.5 rounded-xl bg-[var(--dl-surface-2)] p-2.5">
                    {task.subtasks.map((st) => (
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
                    {task.title}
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
                  onClick={() => switchMode(m as 25 | 50)}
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

            {/* Circular Tick Dial */}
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
          </div>

          <div className="space-y-4">
            <div>
              <div className="dl-eyebrow mb-2">WORKING ON</div>
              <select
                aria-label="Task to focus on"
                value={focusTaskId}
                onChange={(e) => setFocusTaskId(e.target.value)}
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
                onClick={() => setRunning((r) => !r)}
                className="flex flex-1 h-11 items-center justify-center gap-2 rounded-full text-[13.5px] font-semibold text-white shadow-md transition-transform hover:scale-[1.01] active:scale-[0.98] cursor-pointer"
                style={{ background: "var(--dl-mint)" }}
              >
                {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                {running ? "Pause session" : "Start session"}
              </button>
              <button
                type="button"
                aria-label="Reset timer"
                onClick={() => {
                  setRunning(false);
                  setSecondsLeft(mode * 60);
                }}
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
        <NeedsAttention />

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
              const isDoneToday = Boolean(h.days[5] || h.doneToday);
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
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => toggleHabitDay(h.id, idx)}
                          className={`flex h-5 flex-1 items-center justify-center rounded-full text-[9.5px] font-bold transition-all cursor-pointer ${
                            idx === 5 && !on
                              ? "border-[1.5px] text-[var(--dl-ink)]"
                              : on
                              ? "text-white"
                              : "bg-[var(--dl-track)] text-[var(--dl-ink-3)]"
                          }`}
                          style={
                            on
                              ? { background: hex }
                              : idx === 5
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
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Today"].map((d, i) => {
                const isToday = i === 6;
                const todayPct =
                  state.todayMood !== null ? 24 + state.todayMood * 18 : 0;
                return (
                  <div key={d} className="flex flex-col items-center gap-1.5">
                    <div className="w-full h-14 rounded-xl bg-[var(--dl-surface-2)] flex items-end overflow-hidden">
                      {isToday && moodColor && (
                        <motion.div
                          initial={{ height: 0 }}
                          animate={{ height: `${todayPct}%` }}
                          transition={{ type: "spring", stiffness: 280, damping: 26 }}
                          className="w-full rounded-xl transition-colors duration-500"
                          style={{ backgroundColor: moodColor }}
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
