/**
 * What a phone will be told in the coming week. Pure, and only ever built from
 * the planner's own data. The sender runs every 15 minutes and may start 15 late,
 * so the texts give clock times and never "in 25 minutes".
 */
import { billOn, dueIn, paidUpTo, tapMonth } from "../bills";
import { addDays, formatDayMonth, monthKey, weekdayIndex } from "../dates";
import { rollTo } from "../day";
import { formatMoney } from "../money";
import { nudgePageShown, type NudgeKind } from "../nudges";
import { dayBlocks } from "../plan/link";
import { prefsOf } from "../planner-docs";
import { KINDS } from "../notify";
import { formatClock } from "../schedule";
import type { PlannerState } from "../types";

export interface Reminder {
  id: string;
  /** UTC milliseconds. */
  at: number;
  kind: NudgeKind;
  title: string;
  body: string;
}

/** One document in `pushDevices`: a device and what is to be sent to it. */
export interface DeviceDoc {
  uid: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  kinds: NudgeKind[];
  /** Where the device is, as "Asia/Kolkata": another device may write its list. */
  zone: string;
  items: Reminder[];
  nextAt: number | null;
  updatedAt: number;
}

export const DAYS_AHEAD = 7;
export const MAX_ITEMS = 40;
const DEFAULT_LEAD = 45;
const LATE_MIN = 30; // how late one may arrive
const KEEP_MIN = 45; // one not sent yet stays listed this long, for one more run
const FIRST_MIN = 8 * 60;
const LAST_MIN = 22 * 60 - LATE_MIN; // so a late one still arrives before 22:00
const MORNING = 9 * 60;
const FOCUS = 11 * 60;
const TASKS = 18 * 60;
const HABITS = 20 * 60;
const WATER = [10, 12, 14, 16, 18, 20].map((h) => h * 60);

export const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

const clocks = new Map<string, Intl.DateTimeFormat>();
/** What a clock in `zone` shows at `ms`, written as if it were UTC. Throws for a zone that does not exist. */
function wall(ms: number, zone: string): number {
  let clock = clocks.get(zone);
  if (!clock) {
    const two = "2-digit" as const;
    clock = new Intl.DateTimeFormat("en-US", {
      timeZone: zone, hourCycle: "h23", year: "numeric", month: two, day: two, hour: two, minute: two,
    });
    clocks.set(zone, clock);
  }
  const part = Object.fromEntries(clock.formatToParts(ms).map((p) => [p.type, Number(p.value)]));
  return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute);
}
/** The moment a clock in `zone` shows this time, so a day with a clock change keeps its hours. */
function timeOn(day: string, min: number, zone: string): number {
  const shown = Date.parse(`${day}T00:00Z`) + min * 60_000;
  const guess = shown - (wall(shown, zone) - shown);
  return guess - (wall(guess, zone) - shown);
}

/** The planner as it is on `day`. The app stays put when the date goes one back; another zone really is a day behind. */
function onDay(state: PlannerState, day: string): PlannerState {
  return day === addDays(state.currentDate, -1) ? rollTo(rollTo(state, addDays(day, -7)), day) : rollTo(state, day);
}

const minutes = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};

function cut(text: string, max: number): string {
  const clean = text.trim();
  if (clean.length <= max) return clean;
  // Never half of a two-part character such as an emoji
  return `${clean.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, "").trimEnd()}…`;
}
const name = (text: string) => cut(text, 56);

/** Every reminder for the seven days from today in `zone`, past hours included. */
export function planReminders(
  planner: PlannerState,
  now: number,
  kinds: readonly NudgeKind[] = KINDS,
  zone = localZone(),
  /** Instead of the chosen lead for blocks and appointments. */
  leadMin?: number,
): Reminder[] {
  const state = onDay(planner, new Date(wall(now, zone)).toISOString().slice(0, 10));
  const today = state.currentDate;
  // How long before a block or appointment; at least 45, so it still comes before the start
  const lead = leadMin ?? prefsOf(state).lead;
  const wanted = kinds.filter((k) => nudgePageShown(state, k));
  const out: Reminder[] = [];
  const add = (kind: NudgeKind, day: string, min: number, id: string, title: string, body: string) => {
    if (wanted.includes(kind)) {
      out.push({ id: id.slice(0, 200), at: timeOn(day, min, zone), kind, title: cut(title, 80), body: cut(body, 160) });
    }
  };

  for (let ahead = 0; ahead < DAYS_AHEAD; ahead++) {
    const day = addDays(today, ahead);
    const isToday = ahead === 0;
    const events = state.calendarEvents.filter((e) => e.date === day && !e.done);

    // Blocks exist for today only; for later days the timed calendar entries are what is known
    const timed = [
      ...(isToday ? dayBlocks(state) : [])
        .filter((b) => !b.done)
        .map((b) => ({ id: b.id, title: b.title, start: b.startMin, body: b.subtitle || b.location || "On today's plan" })),
      ...events
        .filter((e) => e.time && e.kind !== "bill" && e.kind !== "birthday")
        .map((e) => ({ id: e.id, title: e.title, start: minutes(e.time!), body: "On your calendar" })),
    ];
    const seen = new Set<string>();
    for (const { id, title, start, body } of timed) {
      const at = Math.min(LAST_MIN, Math.max(FIRST_MIN, start - lead));
      const same = `${title}|${start}`;
      // Too early or too late in the day to be told in time, or on both lists
      if (!(start - at >= LATE_MIN && start - at <= lead + LATE_MIN) || seen.has(same)) continue;
      seen.add(same);
      add("block", day, at, `block:${id}:${day}`, `${name(title)} at ${formatClock(start)}`, body);
    }

    for (const [due, when] of [[day, "today"], [addDays(day, 1), "tomorrow"]]) {
      for (const b of state.bills) {
        const month = monthKey(due);
        if (dueIn(b, month) !== due || month <= paidUpTo(b, today)) continue;
        // Money marks the payment owed first, which can still be the month before's
        const hint = tapMonth(billOn(b, today, day), day) === month ? " · mark it paid in Money" : "";
        add("bill", day, MORNING, `bill:${b.id}:${day}`, `${name(b.name)} is due ${when}`,
          `${formatMoney(b.amount)} · ${formatDayMonth(due)}${hint}`);
      }
      for (const p of state.birthdays) {
        if (addDays(today, p.daysLeft) !== due) continue;
        const gifts = p.gifts.length ? `${p.gifts.filter((g) => g.done).length} of ${p.gifts.length} gift ideas done` : "";
        add("birthday", day, MORNING, `birthday:${p.id}:${day}`, `${name(p.name)}'s birthday is ${when}`,
          [!p.ageUnknown && `Turns ${p.turns}`, gifts].filter(Boolean).join(" · "));
      }
    }

    // Open to-dos carry over to the next day
    const open = [
      ...state.tasks.filter((t) => !t.done),
      ...state.laterTasks.filter((t) => !t.done && t.date !== undefined && t.date <= day),
      ...events.filter((e) => e.kind === "task" && !e.time),
    ];
    if (open.length) {
      add("task", day, TASKS, `task:${day}`, `${open.length} to-do${open.length === 1 ? "" : "s"} still open`,
        open.map((t) => t.title.trim()).join(", "));
    }

    const weekday = weekdayIndex(day);
    const habits = state.habits.filter((h) => !isToday || !(h.days[weekday] || h.doneToday));
    if (habits.length) {
      add("habit", day, HABITS, `habit:${day}`, `${habits.length} habit${habits.length === 1 ? "" : "s"} left today`,
        habits.map((h) => h.name.trim()).join(", "));
    }

    const sessions = isToday ? state.focusSessionsDone : 0;
    if (sessions < state.focusSessionsTotal && !(isToday && state.focusTimer.endsAt !== null)) {
      add("focus", day, FOCUS, `focus:${day}`, sessions ? "Time for another focus session" : "No focus session yet",
        sessions ? `${sessions} of ${state.focusSessionsTotal} sessions done` : "A 25 minute sprint is ready on Today");
    }

    const thirsty = state.plants.filter((p) => p.daysUntilWater <= ahead).sort((a, b) => a.daysUntilWater - b.daysUntilWater);
    if (thirsty.length) {
      const late = ahead - thirsty[0].daysUntilWater;
      const more = thirsty.length > 1 ? ` · ${thirsty.length - 1} more waiting` : "";
      add("plant", day, MORNING, `plant:${day}`, `${name(thirsty[0].name)} is thirsty`,
        `${late === 0 ? "Water due today" : `${late} day${late === 1 ? "" : "s"} overdue`}${more}`);
    }

    if (isToday && state.waterGlasses < state.waterGoal) {
      const last = state.waterLastTime ? minutes(state.waterLastTime) : -Infinity;
      for (const slot of WATER) {
        if (slot - last < 90) continue;
        add("water", day, slot, `water:${day}:${slot / 60}`, "Time for a glass of water",
          `${state.waterGlasses} of ${state.waterGoal} glasses so far`);
      }
    }
  }

  const rank = (r: Reminder) => KINDS.indexOf(r.kind);
  return out.sort((a, b) => a.at - b.at || rank(a) - rank(b) || (a.id < b.id ? -1 : 1));
}

/**
 * The list for one device. `waiting` has the times on its stored list by id: one
 * that is due but not sent yet stays. One that was sent does not come back, and
 * one that was moved to an earlier time is not sent as if it were late. One still
 * waiting whose longer lead is already past is sent 45 minutes before instead.
 * (One not on the list may have been sent already, so it is not brought back.)
 */
export function buildReminders(
  state: PlannerState,
  now: number,
  kinds: readonly NudgeKind[],
  zone = localZone(),
  waiting: ReadonlyMap<string, number> = new Map(),
): Reminder[] {
  const oldest = now - KEEP_MIN * 60_000;
  const sendable = (r: Reminder) => r.at > now || (r.at > oldest && waiting.get(r.id) === r.at);
  const short = new Map(
    prefsOf(state).lead > DEFAULT_LEAD ? planReminders(state, now, kinds, zone, DEFAULT_LEAD).map((r) => [r.id, r]) : [],
  );
  return planReminders(state, now, kinds, zone)
    .map((r) => (r.at <= now && waiting.has(r.id) ? (short.get(r.id) ?? r) : r))
    .filter(sendable)
    .sort((a, b) => a.at - b.at) // a stable sort: equal times keep their order
    .slice(0, MAX_ITEMS);
}

const listKey = ({ kinds, zone, items, nextAt }: Pick<DeviceDoc, "kinds" | "zone" | "items" | "nextAt">) =>
  JSON.stringify([[...kinds].sort(), zone, items.map((r) => [r.id, r.at, r.kind, r.title, r.body]), nextAt]);

/** The document with its list made again for where the device is, or null when that changes nothing. */
export function refreshDevice(
  doc: DeviceDoc,
  state: PlannerState,
  now: number,
  { kinds, zone }: Pick<DeviceDoc, "kinds" | "zone"> = doc,
): DeviceDoc | null {
  const items = buildReminders(state, now, kinds, zone, new Map(doc.items.map((r) => [r.id, r.at])));
  const nextAt = items[0]?.at ?? null;
  if (listKey({ kinds, zone, items, nextAt }) === listKey(doc)) return null;
  // Exactly the agreed fields, whatever the stored one had
  const { uid, endpoint, p256dh, auth } = doc;
  return { uid, endpoint, p256dh, auth, kinds, zone, items, nextAt, updatedAt: now };
}
