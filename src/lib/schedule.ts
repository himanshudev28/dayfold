import type { CalendarEvent, ScheduleBlock } from "./types";

/** "Free time" is measured against this 16-hour waking window (06:00–22:00). */
export const DAY_START_MIN = 6 * 60;
export const DAY_END_MIN = 22 * 60;

export function formatClock(min: number) {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** 95 -> "1h 35m", 60 -> "1h", 45 -> "45m" */
export function formatDuration(mins: number) {
  const safe = Math.max(0, Math.round(mins));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  return h > 0 ? `${h}h` : `${m}m`;
}

const endOf = (b: ScheduleBlock) => b.startMin + b.durationMin;

export function isBlockActive(b: ScheduleBlock, nowMin: number) {
  return b.startMin <= nowMin && nowMin < endOf(b);
}

/**
 * Single source of truth for "what is on now / next", shared by the hero dial,
 * the Your day timeline and the Day notes sidebar so they can never disagree.
 */
export function getDayStatus(blocks: ScheduleBlock[], nowMin: number) {
  // Dragging changes start times but not array order, so always sort first.
  const sorted = [...blocks].sort((a, b) => a.startMin - b.startMin);
  const current = sorted.find((b) => isBlockActive(b, nowMin));
  const ahead = sorted.filter((b) => b.startMin > nowMin && !b.done);
  const upcoming = sorted.filter(
    (b) => isBlockActive(b, nowMin) || (b.startMin > nowMin && !b.done)
  );
  const doneMin = sorted
    .filter((b) => b.done || endOf(b) <= nowMin)
    .reduce((sum, b) => sum + b.durationMin, 0);
  return { sorted, current, next: ahead[0], ahead, upcoming, doneMin };
}

/** Minutes of [from, to) covered by blocks, counting overlaps once. */
export function coveredMinutes(blocks: ScheduleBlock[], from: number, to: number) {
  let covered = 0;
  let cursor = from;
  for (const b of [...blocks].sort((a, z) => a.startMin - z.startMin)) {
    const start = Math.max(cursor, b.startMin);
    const end = Math.min(to, endOf(b));
    if (end > start) {
      covered += end - start;
      cursor = end;
    }
  }
  return covered;
}

/** How long an event is on its day: an hour, unless it has a length of its own. */
export const eventMinutes = (e: Pick<CalendarEvent, "durationMin">, startMin: number) =>
  Math.min(e.durationMin || 60, 24 * 60 - startMin);

/**
 * Today's timed calendar events in the shape of blocks, so that they count as
 * part of the day.
 */
export function todaysEvents(events: CalendarEvent[], todayKey: string): ScheduleBlock[] {
  return events.flatMap((e) => {
    if (e.date !== todayKey || !e.time) return [];
    const [h, m] = e.time.split(":").map(Number);
    const startMin = h * 60 + m;
    return {
      id: e.id,
      title: e.title,
      startMin,
      durationMin: eventMinutes(e, startMin),
      subtitle: "Calendar",
      tone: e.tone,
      category: e.category,
      done: e.done,
    };
  });
}
