"use client";

import React from "react";
import { Check, Maximize2 } from "lucide-react";
import { lanes, type Row } from "@/lib/plan/bands";
import { formatClock, formatDuration } from "@/lib/schedule";
import type { ScheduleBlock, ToneKey } from "@/lib/types";
import type { DragItem, DragPreview } from "./useBlockDrag";

const BLOCK_H = 48;
const STRIDE = BLOCK_H + 6;
/** Room above the first lane for the hour labels. */
const TOP = 20;

const GRADIENT: Record<ToneKey, string> = {
  blue: "linear-gradient(150deg, #4f6bff 0%, #2f45d6 100%)",
  violet: "linear-gradient(150deg, #9a7dff 0%, #6a4ae8 100%)",
  coral: "linear-gradient(150deg, #ff8fa6 0%, #e5486a 100%)",
  green: "linear-gradient(150deg, #2fd39a 0%, #0e9f6e 100%)",
  sky: "linear-gradient(150deg, #5ec8ff 0%, #1d8fe1 100%)",
  sun: "linear-gradient(150deg, #ffd25e 0%, #f5a700 100%)",
  pink: "linear-gradient(150deg, #ff9ccf 0%, #e0559b 100%)",
  ink: "linear-gradient(150deg, #3a4370 0%, #0e1530 100%)",
};

const span = (start: number, duration: number) => `${formatClock(start)}–${formatClock(start + duration)}`;
const hh = (min: number) => (min === 24 * 60 ? "24" : formatClock(min).slice(0, 2));

interface Props {
  name: string;
  row: Row & { blocks: ScheduleBlock[] };
  width: number;
  free: number;
  nowMin: number;
  nowLabel: string;
  eventIds: Set<string>;
  currentId?: string;
  entering: boolean;
  preview: DragPreview | null;
  bind: (item: DragItem) => React.DOMAttributes<HTMLElement>;
  onKey: (e: React.KeyboardEvent, block: ScheduleBlock) => void;
  onOpen: (id: string) => void;
  /** Absent while the Calendar page is hidden: an event is then only shown. */
  onOpenEvent?: () => void;
}

/** One lane of "Your day": its free time, its blocks and, on the row holding now, the line. */
export function BandRow(props: Props) {
  const { name, row, width, free, nowMin, nowLabel, preview, entering } = props;
  const length = row.to - row.from;
  const pxPerMin = width / length;
  const { boxes, count } = lanes(row.blocks, pxPerMin, row);
  const laneCount = Math.max(1, count);
  const over = nowMin >= row.to;
  const isNowRow = nowMin >= row.from && nowMin < row.to;
  const pct = (min: number) => `${((min - row.from) / length) * 100}%`;
  const range = `${hh(row.from)} to ${hh(row.to)}`;

  // Where the dragged thing would land, in the first lane that has room for it there
  let outline: { left: number; width: number; lane: number } | null = null;
  if (preview && preview.start !== null && preview.start >= row.from && preview.start < row.to) {
    const moving = { id: "\uffff", startMin: preview.start, durationMin: preview.item.durationMin };
    const others = row.blocks.filter((b) => b.id !== preview.item.id);
    const box = lanes([...others, moving], pxPerMin, row).boxes[moving.id];
    outline = { ...box, lane: Math.min(box.lane, laneCount - 1) };
  }

  return (
    <div data-row={row.from} data-over={over || undefined} className="dl-band" role="group" aria-label={`${name}, ${range}`}>
      <div className="flex items-baseline gap-2 px-0.5">
        <h3 className="text-[12.5px] font-bold text-[var(--dl-ink)]">{name}</h3>
        <span className="text-[11.5px] text-[var(--dl-ink-3)] tabular-nums">{range}</span>
        <span className="ml-auto flex items-center gap-1 text-[11.5px] font-semibold text-[var(--dl-ink-2)] tabular-nums">
          {over ? (
            <>
              <Check aria-hidden="true" className="h-3 w-3" />
              done
            </>
          ) : free > 0 ? (
            `${formatDuration(free)} free`
          ) : (
            "full"
          )}
        </span>
      </div>

      <div data-lane className="relative mt-1.5" style={{ height: TOP + laneCount * STRIDE - 2 }}>
        <div aria-hidden="true" className="dl-lane pointer-events-none absolute inset-0 rounded-[14px]" />
        {Array.from({ length: Math.ceil(length / 60) }, (_, i) => row.from + i * 60).map((min) => (
          <span
            key={min}
            aria-hidden="true"
            className="dl-hour pointer-events-none absolute inset-y-0 border-l border-[var(--dl-line)] pl-1 text-[10px] leading-[18px] font-medium text-[var(--dl-ink-3)] tabular-nums first-of-type:border-l-0"
            style={{ left: pct(min) }}
          >
            {hh(min)}
          </span>
        ))}

        {outline && (
          <div
            aria-hidden="true"
            data-testid="drop-slot"
            className="pointer-events-none absolute z-20 rounded-[14px] border-2 border-dashed border-[var(--dl-primary)] bg-[var(--dl-primary-soft)]/80"
            style={{ left: outline.left, width: outline.width, top: TOP + outline.lane * STRIDE, height: BLOCK_H }}
          />
        )}

        {row.blocks.map((b, i) => {
          const box = boxes[b.id];
          const event = props.eventIds.has(b.id);
          const isNow = b.id === props.currentId;
          const drag = preview?.item.id === b.id ? preview : null;
          const past = b.done || b.startMin + b.durationMin <= nowMin;
          const cut = box.continuesTo !== undefined ? `continues to ${formatClock(box.continuesTo)}` : "";
          const short = box.continuesTo !== undefined ? `to ${formatClock(box.continuesTo)}` : "";
          const label = `${b.title}, ${formatClock(b.startMin)} to ${formatClock(b.startMin + b.durationMin)}`;
          const narrow = box.width < 96;
          const text = (
            <span className={`dl-block-text relative block py-1.5 text-left ${narrow ? "px-1.5" : "px-2.5"}`}>
              <p className={`truncate font-semibold ${narrow ? "text-[11px]" : "text-[12.5px]"} leading-[17px]`}>
                {b.title}
              </p>
              <p className="truncate text-[10.5px] leading-[15px] opacity-85 tabular-nums">
                {narrow ? short || formatClock(b.startMin) : cut || span(b.startMin, b.durationMin)}
              </p>
            </span>
          );
          return (
            <div
              key={b.id}
              data-drag-box
              className={`absolute ${drag ? "z-30" : ""}`}
              style={{ left: box.left, width: box.width, top: TOP + box.lane * STRIDE, height: BLOCK_H }}
            >
              {drag?.moved && drag.start !== null && (
                <span data-testid="drag-time" className="dl-timepill">
                  {span(drag.start, b.durationMin)}
                </span>
              )}
              {drag && !drag.moved && (
                <span data-testid="drag-time" className="dl-timepill">
                  {span(b.startMin, b.durationMin)}
                </span>
              )}
              {event ? (
                <EventBox
                  onOpen={props.onOpenEvent}
                  label={label}
                  past={past}
                  tone={b.tone}
                >
                  {text}
                </EventBox>
              ) : (
                <div
                  role="button"
                  tabIndex={0}
                  data-block={b.id}
                  aria-label={`${label}${b.done ? ", done" : ""}${isNow ? ", happening now" : ""}${cut ? `, ${cut}` : ""}. Arrow keys move it, Delete removes it`}
                  title={`${b.title} (${span(b.startMin, b.durationMin)}) · Drag to move or tap to open`}
                  {...props.bind({ id: b.id, kind: "block", startMin: b.startMin, durationMin: b.durationMin })}
                  onKeyDown={(e) => props.onKey(e, b)}
                  // Finished or already over: fades back (see .dl-block in globals.css)
                  data-past={past || undefined}
                  className={`dl-block group relative h-full w-full touch-manipulation overflow-hidden rounded-[12px] text-white select-none [-webkit-touch-callout:none] ${
                    entering ? "dl-block-pop" : ""
                  } ${drag ? "dl-lifted cursor-grabbing" : "cursor-grab"}`}
                  style={{
                    ...(entering && { animationDelay: `${120 + Math.min(i, 8) * 40}ms` }),
                    // The block happening now is ringed in its own colour
                    ...(isNow && !drag && { boxShadow: `0 0 0 2px var(--dl-surface), 0 0 0 4px var(--dl-tone-${b.tone})` }),
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="dl-block-fill pointer-events-none absolute inset-0 overflow-hidden rounded-[12px]"
                    style={{ background: GRADIENT[b.tone] }}
                  >
                    {isNow && (
                      <span
                        data-testid="block-elapsed"
                        className="absolute inset-0 origin-left bg-white/25"
                        style={{ transform: `scaleX(${Math.min(1, Math.max(0, (nowMin - b.startMin) / b.durationMin))})` }}
                      />
                    )}
                  </span>
                  {!narrow && (
                    <Maximize2
                      aria-hidden="true"
                      className="pointer-events-none absolute top-2 right-2 h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                    />
                  )}
                  {text}
                </div>
              )}
            </div>
          );
        })}

        {isNowRow && (
          <div data-testid="now-line" className="pointer-events-none absolute inset-0 z-10">
            <span
              suppressHydrationWarning
              className="absolute top-0 -translate-x-1/2 rounded-full bg-[var(--dl-coral)] px-1.5 text-[10.5px] leading-[17px] font-bold text-[var(--dl-on-tone)] tabular-nums"
              style={{ left: `clamp(22px, ${pct(nowMin)}, calc(100% - 22px))` }}
            >
              {nowLabel}
            </span>
            <span
              data-testid="now-bar"
              className="absolute top-3 bottom-0 w-[2px] -translate-x-1/2 bg-[var(--dl-coral)]"
              style={{ left: pct(nowMin) }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

/** A calendar event in the lane: a button to the Calendar, or only a box while that page is hidden. */
function EventBox(p: { onOpen?: () => void; label: string; past: boolean; tone: ScheduleBlock["tone"]; children: React.ReactNode }) {
  const Box = p.onOpen ? "button" : "div";
  return (
    <Box
      {...(p.onOpen
        ? { type: "button" as const, onClick: p.onOpen, "aria-label": `${p.label}, calendar event. Opens the Calendar` }
        : { role: "group", "aria-label": `${p.label}, calendar event` })}
      data-past={p.past || undefined}
      className={`dl-event h-full w-full overflow-hidden rounded-[12px] border-[1.5px] border-dashed text-left ${p.onOpen ? "cursor-pointer" : ""}`}
      style={{ background: `var(--dl-soft-${p.tone})`, borderColor: `var(--dl-tone-${p.tone})`, color: `var(--dl-tone-${p.tone})` }}
    >
      {p.children}
    </Box>
  );
}
