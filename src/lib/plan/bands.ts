/** The rows of "Your day": which block goes where, and points to minutes. No React, no DOM. */
import { coveredMinutes } from "../schedule";
import type { ScheduleBlock } from "../types";

export type BandLayout = "desktop" | "phone";

export interface Row {
  /** Minutes from midnight. */
  from: number;
  to: number;
}

const FIRST = 6 * 60;
const MIDNIGHT = 24 * 60;
const STEP = 15;
/** The narrowest a block is drawn. */
export const MIN_BLOCK_PX = 44;

/**
 * Three rows of 6 hours from 06:00, or six of 3 on a phone, each with the blocks
 * that start in it. A block before 06:00 widens the first row, to a whole hour.
 */
export function rowsFor<T extends Pick<ScheduleBlock, "startMin">>(
  blocks: T[],
  layout: BandLayout,
): (Row & { blocks: T[] })[] {
  const size = (layout === "phone" ? 3 : 6) * 60;
  const earliest = Math.min(FIRST, ...blocks.map((b) => Math.floor(b.startMin / 60) * 60));
  return Array.from({ length: (MIDNIGHT - FIRST) / size }, (_, i) => {
    const from = i ? FIRST + i * size : Math.max(0, earliest);
    const to = FIRST + (i + 1) * size;
    return { from, to, blocks: blocks.filter((b) => b.startMin >= from && b.startMin < to) };
  });
}

export interface BlockBox {
  /** Pixels from the left of the row. */
  left: number;
  width: number;
  lane: number;
  /** The end of a block that is cut at the end of the row: "continues to 13:30". */
  continuesTo?: number;
}

/**
 * Where the blocks of one row are drawn, by id, and how many lanes they need.
 * Lanes follow the drawn width, which is never under 44px, so a short block takes
 * more of the row than its time. One too near the end is drawn just inside it.
 */
export function lanes(
  blocks: Pick<ScheduleBlock, "id" | "startMin" | "durationMin">[],
  pxPerMin: number,
  row: Row = { from: 0, to: MIDNIGHT },
): { boxes: Record<string, BlockBox>; count: number } {
  const rowPx = (row.to - row.from) * pxPerMin;
  const ends: number[] = [];
  const boxes: Record<string, BlockBox> = {};
  for (const b of [...blocks].sort((a, z) => a.startMin - z.startMin || a.id.localeCompare(z.id))) {
    const end = b.startMin + b.durationMin;
    const x = (b.startMin - row.from) * pxPerMin;
    const width = Math.max(MIN_BLOCK_PX, Math.min(b.durationMin * pxPerMin, rowPx - x));
    const left = Math.max(0, Math.min(x, rowPx - width));
    // A hair of slack, so that blocks which only touch share a lane
    let lane = ends.findIndex((e) => e <= left + 0.01);
    if (lane < 0) lane = ends.length;
    ends[lane] = left + width;
    boxes[b.id] = { left, width, lane, ...(end > row.to && { continuesTo: end }) };
  }
  return { boxes, count: ends.length };
}

/** The quarter hour at `x` pixels into a row `widthPx` wide. */
export function pointToMinute(row: Row, x: number, widthPx: number) {
  const raw = row.from + (widthPx > 0 ? x / widthPx : 0) * (row.to - row.from);
  return Math.max(row.from, Math.min(row.to - STEP, Math.round(raw / STEP) * STEP));
}

/** The row holding a minute and how far into it, or null for a minute that is on none. */
export function minuteToPoint(rows: Row[], min: number, widthPx: number): { row: number; x: number } | null {
  const row = rows.findIndex((r) => min >= r.from && min < r.to);
  if (row < 0) return null;
  const { from, to } = rows[row];
  return { row, x: ((min - from) / (to - from)) * widthPx };
}

/**
 * Free minutes of a row. Pass the whole day's blocks and events, so that one
 * running on from the row before is counted.
 */
export const freeIn = (blocks: ScheduleBlock[], { from, to }: Row) => to - from - coveredMinutes(blocks, from, to);
