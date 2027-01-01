/**
 * Reads a calendar file (.ics, RFC 5545) into planner events. Nothing leaves the
 * device. Never throws: what cannot be read is counted as skipped.
 */
import { addDays, diffDays, isDateKey, toKey, type DateKey } from "./dates";
import { CATEGORY_TONE } from "./items";
import type { CalendarEvent } from "./types";

export type ImportedEvent = Omit<CalendarEvent, "id">;

export interface IcsResult {
  events: ImportedEvent[];
  /** Events of the file that were not brought in: unreadable, cancelled or over the cap. */
  skipped: number;
  /** Events brought in with less than the file said: a repeat or a length that cannot be kept. */
  simplified: number;
  /** The cap was reached, so there is more in the file. */
  capped: boolean;
  /** Events left out because the calendar passed in has them already. */
  duplicates: number;
}

export const MAX_ICS_EVENTS = 500;
/** For the screen to check before reading a file. */
export const MAX_ICS_BYTES = 2_000_000;
/**
 * The planner draws an event on its own date only (`weekly` is a label), so a
 * weekly one is written out, one event a week, this far ahead.
 */
export const WEEKS_AHEAD = 26;

interface Prop {
  value: string;
  params: Record<string, string>;
}
type Component = Record<string, Prop[]>;

/** "NAME;A=1;B=\"x:y\":value"; the quoted parts may hold ":" and ";". */
const LINE = /^([A-Za-z0-9-]+)((?:;[^=;:]+=(?:"[^"]*"|[^;:",]*)(?:,(?:"[^"]*"|[^;:",]*))*)*):(.*)$/;
const PARAM = /;([^=;:]+)=("[^"]*"|[^;:]*)/g;

function readComponents(text: string): Component[] {
  const lines = text.replace(/^\uFEFF/, "").replace(/\r\n?|\n/g, "\n").replace(/\n[ \t]/g, "").split("\n");
  const found: Component[] = [];
  let open: Component | null = null;
  let inner = 0; // alarms and the like inside an event
  for (const line of lines) {
    const m = LINE.exec(line);
    if (!m) continue;
    const name = m[1].toUpperCase();
    const value = m[3];
    if (name === "BEGIN") {
      if (open) inner += 1;
      else if (value.trim().toUpperCase() === "VEVENT") open = {};
    } else if (name === "END") {
      if (inner) inner -= 1;
      else if (open && value.trim().toUpperCase() === "VEVENT") {
        found.push(open);
        open = null;
      }
    } else if (open && !inner) {
      const params: Record<string, string> = {};
      for (const p of m[2].matchAll(PARAM)) params[p[1].toUpperCase()] = p[2].replace(/^"|"$/g, "");
      (open[name] ??= []).push({ value, params });
    }
  }
  // A file cut off mid-event still counts it, as one that cannot be trusted
  if (open) found.push({});
  return found;
}

const unescapeText = (s: string) => s.replace(/\\([\\;,nN])/g, (_, c: string) => (c === "n" || c === "N" ? "\n" : c));

/** A wall-clock reading: a date, and minutes from midnight unless it is a whole day. */
interface Wall {
  date: DateKey;
  min?: number;
  /** Where that clock is; not set for one that is the reader's own. */
  zone?: string;
}

/** Outlook writes Windows names for the zones. */
const WINDOWS_ZONES: Record<string, string> = {
  "India Standard Time": "Asia/Kolkata",
  "GMT Standard Time": "Europe/London",
  "W. Europe Standard Time": "Europe/Berlin",
  "Romance Standard Time": "Europe/Paris",
  "Central Europe Standard Time": "Europe/Budapest",
  "Eastern Standard Time": "America/New_York",
  "Central Standard Time": "America/Chicago",
  "Mountain Standard Time": "America/Denver",
  "Pacific Standard Time": "America/Los_Angeles",
  "Arabian Standard Time": "Asia/Dubai",
  "Singapore Standard Time": "Asia/Singapore",
  "China Standard Time": "Asia/Shanghai",
  "Tokyo Standard Time": "Asia/Tokyo",
  "AUS Eastern Standard Time": "Australia/Sydney",
  "New Zealand Standard Time": "Pacific/Auckland",
};

const formats = new Map<string, Intl.DateTimeFormat | null>();
function formatFor(zone: string) {
  let f = formats.get(zone);
  if (f === undefined) {
    try {
      f = new Intl.DateTimeFormat("en-US", {
        timeZone: zone,
        hourCycle: "h23",
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
      });
    } catch {
      f = null;
    }
    formats.set(zone, f);
  }
  return f;
}

/** A zone this browser knows, or nothing: the time is then taken as written. */
function zoneOf(tzid: string | undefined) {
  if (!tzid) return undefined;
  // Some programs write "/mozilla.org/20070129_1/Europe/Berlin"
  const name = WINDOWS_ZONES[tzid] ?? (tzid.startsWith("/") ? tzid.split("/").slice(-2).join("/") : tzid);
  return formatFor(name) ? name : undefined;
}

const utcMs = (date: DateKey, min: number) => {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d, 0, min);
};

/** How far the zone's clock is ahead of UTC at that moment. */
function offsetAt(ms: number, zone: string) {
  const p: Record<string, number> = {};
  for (const part of formatFor(zone)!.formatToParts(ms)) p[part.type] = Number(part.value);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - ms;
}

/** The moment a wall-clock reading stands for. */
function instant(w: Wall): number {
  const min = w.min ?? 0;
  if (!w.zone) {
    const [y, m, d] = w.date.split("-").map(Number);
    return new Date(y, m - 1, d, 0, min).getTime();
  }
  const guess = utcMs(w.date, min);
  const first = guess - offsetAt(guess, w.zone);
  return guess - offsetAt(first, w.zone);
}

/** The reading on the reader's own clock. */
function local(w: Wall): Wall {
  if (!w.zone || w.min === undefined) return w;
  const d = new Date(instant(w));
  return { date: toKey(d), min: d.getHours() * 60 + d.getMinutes() };
}

function readWall(prop: Prop | undefined): Wall | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(prop?.value.trim() ?? "");
  if (!m) return null;
  const date = `${m[1]}-${m[2]}-${m[3]}`;
  if (!isDateKey(date)) return null;
  if (m[4] === undefined) return { date };
  const [h, min] = [Number(m[4]), Number(m[5])];
  if (h > 23 || min > 59) return null;
  return { date, min: h * 60 + min, zone: m[7] ? "UTC" : zoneOf(prop!.params.TZID) };
}

/** "P1DT2H30M" in minutes. */
function durationMinutes(value: string | undefined) {
  const m = /^\+?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:\d+S)?)?$/.exec(value?.trim() ?? "");
  if (!m) return undefined;
  const [w, d, h, min] = m.slice(1).map((n) => Number(n ?? 0));
  return (w * 7 + d) * 1440 + h * 60 + min;
}

interface Length {
  minutes?: number; // of a timed event
  days: number; // of a whole-day event
}

function lengthOf(c: Component, start: Wall): Length {
  const end = readWall(c.DTEND?.[0]);
  const duration = durationMinutes(c.DURATION?.[0]?.value);
  if (start.min === undefined) {
    const days = end ? diffDays(start.date, end.date) : duration !== undefined ? duration / 1440 : 1;
    return { days };
  }
  const minutes = end && end.min !== undefined ? Math.round((instant(end) - instant(start)) / 60_000) : duration;
  return { minutes: minutes !== undefined && minutes > 0 ? minutes : undefined, days: 1 };
}

type Rule = Record<string, string>;

const ruleOf = (c: Component): Rule =>
  Object.fromEntries(
    (c.RRULE?.[0]?.value ?? "").toUpperCase().split(";").filter(Boolean).map((p) => p.split("=") as [string, string]),
  );

interface WeeklyRule {
  /** Last moment a repeat may start, or nothing for one without an end. */
  until?: number;
  count?: number;
}

const WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

const utcDate = (date: DateKey) => new Date(utcMs(date, 0));

/** UNTIL and COUNT; nothing when they cannot be read. */
function endOf({ UNTIL, COUNT }: Rule, start: Wall): WeeklyRule | null {
  const rule: WeeklyRule = {};
  if (COUNT !== undefined) {
    if (!/^\d+$/.test(COUNT)) return null;
    rule.count = Number(COUNT);
  }
  if (UNTIL !== undefined) {
    const until = readWall({ value: UNTIL, params: {} });
    if (!until) return null;
    // A bare date takes in the whole of that day
    rule.until = instant(until.min === undefined ? { ...until, min: 1439, zone: start.zone } : until);
  }
  return rule;
}

/** The rule, when it says no more than "every week on the day it starts". */
function weeklyRule(c: Component, start: Wall): WeeklyRule | null {
  if (!c.RRULE || c.RRULE.length !== 1 || c.RDATE || c.EXRULE) return null;
  const parts = ruleOf(c);
  const { FREQ, INTERVAL, BYDAY, UNTIL, COUNT, WKST, ...other } = parts;
  void [UNTIL, COUNT, WKST];
  const day = WEEKDAYS[utcDate(start.date).getUTCDay()];
  if (FREQ !== "WEEKLY" || (INTERVAL && INTERVAL !== "1") || (BYDAY && BYDAY !== day)) return null;
  if (Object.keys(other).length) return null;
  return endOf(parts, start);
}

/** Whether one week of a series was cancelled (EXDATE) or moved (RECURRENCE-ID). */
const isLeftOut = (wall: Wall, out: Wall[]) =>
  out.some((x) => (x.min === undefined || wall.min === undefined ? x.date === wall.date : instant(x) === instant(wall)));

/** The dates (in the start's own zone) of a weekly event from `today` on. */
function weeklyDates(start: Wall, rule: WeeklyRule, today: DateKey, leftOut: Wall[]): Wall[] {
  const behind = diffDays(start.date, today);
  // One week early, since the reader's date can be a day off the start zone's
  const first = Math.max(0, Math.floor(behind / 7) - 1);
  const horizon = addDays(today, WEEKS_AHEAD * 7);
  const out: Wall[] = [];
  for (let k = first; rule.count === undefined || k < rule.count; k++) {
    const wall = { ...start, date: addDays(start.date, k * 7) };
    if (rule.until !== undefined && instant(wall) > rule.until) break;
    const seen = local(wall).date;
    if (seen >= horizon) break;
    if (seen >= today && !isLeftOut(wall, leftOut)) out.push(wall);
  }
  // One that starts beyond the horizon is still brought in, once
  if (!out.length && local(start).date >= horizon && !isLeftOut(start, leftOut)) out.push(start);
  return out;
}

/** Whether a date is one of the series; nothing for a rule that is not understood. */
function matcher(rule: Rule, startDate: DateKey): ((date: DateKey) => boolean) | null {
  const { FREQ, INTERVAL, BYDAY, BYMONTHDAY, BYMONTH, BYSETPOS, WKST, UNTIL, COUNT, ...other } = rule;
  void [UNTIL, COUNT];
  const every = Number(INTERVAL ?? 1);
  if (Object.keys(other).length || !Number.isInteger(every) || every < 1) return null;
  const numbers = (s: string | undefined) => s?.split(",").map(Number);
  const months = numbers(BYMONTH);
  const monthDays = numbers(BYMONTHDAY);
  const positions = numbers(BYSETPOS);
  const days = BYDAY?.split(",").map((d) => /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(d));
  if (days?.some((d) => !d)) return null;
  const start = utcDate(startDate);
  const inMonths = (d: Date) => !months || months.includes(d.getUTCMonth() + 1);
  const lengthOfMonth = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  /** BYDAY, where "2TU" is the second Tuesday of the month and "-1FR" the last Friday. */
  const onDay = (d: Date) =>
    days!.some((m) => {
      if (WEEKDAYS.indexOf(m![2]) !== d.getUTCDay()) return false;
      const nth = Number(m![1] ?? 0);
      if (!nth) return true;
      const at = d.getUTCDate();
      return nth > 0 ? Math.ceil(at / 7) === nth : -Math.ceil((lengthOfMonth(d) - at + 1) / 7) === nth;
    });

  if (FREQ === "DAILY" || FREQ === "WEEKLY") {
    if (monthDays || positions || days?.some((m) => m![1])) return null;
    if (FREQ === "DAILY") {
      return (date) => {
        const d = utcDate(date);
        return diffDays(startDate, date) % every === 0 && inMonths(d) && (!days || onDay(d));
      };
    }
    const firstDay = Math.max(0, WEEKDAYS.indexOf(WKST ?? "MO"));
    const weekStart = addDays(startDate, -((start.getUTCDay() - firstDay + 7) % 7));
    return (date) => {
      const d = utcDate(date);
      return (
        Math.floor(diffDays(weekStart, date) / 7) % every === 0 &&
        inMonths(d) &&
        (days ? onDay(d) : d.getUTCDay() === start.getUTCDay())
      );
    };
  }
  if (FREQ !== "MONTHLY" && FREQ !== "YEARLY") return null;
  // "The 20th Monday of the year" is not worked out here
  if (FREQ === "YEARLY" && days && !months) return null;

  const onDate = (d: Date) => {
    const at = d.getUTCDate();
    if (monthDays && !monthDays.some((n) => at === (n > 0 ? n : lengthOfMonth(d) + 1 + n))) return false;
    if (days) return onDay(d);
    return Boolean(monthDays) || at === start.getUTCDate();
  };
  return (date) => {
    const d = utcDate(date);
    const years = d.getUTCFullYear() - start.getUTCFullYear();
    const apart = FREQ === "YEARLY" ? years : years * 12 + d.getUTCMonth() - start.getUTCMonth();
    if (apart % every !== 0 || !inMonths(d)) return false;
    if (FREQ === "YEARLY" && !months && d.getUTCMonth() !== start.getUTCMonth()) return false;
    if (!onDate(d)) return false;
    if (!positions) return true;
    const all: number[] = [];
    for (let day = 1; day <= lengthOfMonth(d); day++) {
      if (onDate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), day)))) all.push(day);
    }
    return positions.some((n) => all.at(n > 0 ? n - 1 : n) === d.getUTCDate());
  };
}

/** The next time a repeat happens from `today` on, or nothing when it has ended. */
function nextOccurrence(c: Component, start: Wall, today: DateKey, leftOut: Wall[]): Wall | null {
  const parts = ruleOf(c);
  const end = endOf(parts, start);
  const matches = end && matcher(parts, start.date);
  if (!matches) return null;
  // A count has to be followed from the start; without one, begin near today
  const from = end.count === undefined ? Math.max(0, diffDays(start.date, today) - 1) : 0;
  let seen = 0;
  // Far enough for a leap day, and for a long count of a slow repeat
  for (let k = from; k < from + 366 * 30; k++) {
    const date = addDays(start.date, k);
    if (k > 0 && !matches(date)) continue;
    const wall = { ...start, date };
    if (end.count !== undefined && ++seen > end.count) return null;
    if (end.until !== undefined && instant(wall) > end.until) return null;
    if (date >= addDays(today, -1) && local(wall).date >= today && !isLeftOut(wall, leftOut)) return wall;
    if (date > "2099-12-31") break;
  }
  return null;
}

const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

function toEvent(title: string, wall: Wall, length: Length, weekly: boolean): ImportedEvent {
  const at = local(wall);
  const minutes = length.minutes === undefined ? 60 : Math.min(length.minutes, 1440);
  return {
    date: at.date,
    title,
    category: "Me",
    tone: CATEGORY_TONE.Me,
    kind: "event",
    ...(at.min === undefined ? {} : { time: hhmm(at.min) }),
    // An hour is what an event without a length takes
    ...(at.min !== undefined && minutes !== 60 ? { durationMin: minutes } : {}),
    ...(weekly ? { weekly: true } : {}),
  };
}

/** A date such as EXDATE, which may list several with commas. */
const wallsOf = (props: Prop[] | undefined): Wall[] =>
  (props ?? []).flatMap((p) => p.value.split(",").flatMap((value) => readWall({ ...p, value }) ?? []));

const sameAs = (e: Pick<CalendarEvent, "title" | "date" | "time">) =>
  JSON.stringify([e.title.trim().toLowerCase(), e.date, e.time ?? ""]);

/** Weekly repeats this close count as much as a single event when the cap is short. */
const NEAR_DAYS = 28;

interface Candidate {
  event: ImportedEvent;
  /** The event of the file it came from. */
  from: number;
}

/**
 * What fits under the cap: what is coming, nearest first, with the far weeks of
 * weekly events after the single ones; then what is past, newest first.
 */
function underCap(found: Candidate[], today: DateKey): Candidate[] {
  if (found.length <= MAX_ICS_EVENTS) return found;
  const near = addDays(today, NEAR_DAYS);
  const rank = ({ event: e }: Candidate) => (e.date < today ? 2 : e.weekly && e.date >= near ? 1 : 0);
  const best = [...found].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (rank(a) === 2 ? b.event.date.localeCompare(a.event.date) : a.event.date.localeCompare(b.event.date)),
  );
  const kept = new Set(best.slice(0, MAX_ICS_EVENTS));
  return found.filter((c) => kept.has(c)); // in the order of the file
}

/**
 * `today` decides which weeks of a repeating event are brought in. Pass the
 * calendar as `existing`, so what it already has takes no room under the cap.
 */
export function parseIcs(text: string, today: DateKey, existing?: CalendarEvent[]): IcsResult {
  const result: IcsResult = { events: [], skipped: 0, simplified: 0, capped: false, duplicates: 0 };
  if (typeof text !== "string") return result;
  const components = readComponents(text);
  // The weeks of each series that were moved or changed: they are events of their own
  const moved = new Map<string | undefined, Wall[]>();
  // A change to "this and all later ones" leaves no week of the rule to trust
  const rewritten = new Set<string | undefined>();
  for (const c of components) {
    const id = c["RECURRENCE-ID"]?.[0];
    if (!id) continue;
    const uid = c.UID?.[0]?.value;
    if (id.params.RANGE) rewritten.add(uid);
    moved.set(uid, [...(moved.get(uid) ?? []), ...wallsOf([id])]);
  }

  const seen = existing && new Set(existing.map(sameAs));
  const found: Candidate[] = [];
  const simplified = new Set<number>();
  components.forEach((c, from) => {
    try {
      const start = readWall(c.DTSTART?.[0]);
      if (!start || c.STATUS?.[0]?.value.trim().toUpperCase() === "CANCELLED") {
        result.skipped += 1;
        return;
      }
      const title =
        unescapeText(c.SUMMARY?.[0]?.value ?? "").replace(/\s+/g, " ").trim().slice(0, 200) || "Untitled event";
      const length = lengthOf(c, start);
      const repeats = Boolean(c.RRULE || c.RDATE) && !c["RECURRENCE-ID"];
      const uid = c.UID?.[0]?.value;
      const leftOut = repeats ? [...wallsOf(c.EXDATE), ...(moved.get(uid) ?? [])] : [];
      const rule = repeats && !rewritten.has(uid) ? weeklyRule(c, start) : null;
      const dates = rule ? weeklyDates(start, rule, today, leftOut) : [];
      // A repeat that cannot be kept goes on its next date, not the one it began on
      const walls = dates.length ? dates : [(repeats && nextOccurrence(c, start, today, leftOut)) || start];
      // The planner keeps dates of four-digit years between these
      if (walls[0].date < "1900-01-01" || walls[0].date > "2099-12-31") {
        result.skipped += 1;
        return;
      }
      for (const wall of walls) {
        const event = toEvent(title, wall, length, dates.length > 0);
        if (seen) {
          const key = sameAs(event);
          if (seen.has(key)) {
            result.duplicates += 1;
            continue;
          }
          seen.add(key);
        }
        found.push({ event, from });
      }
      // A repeat that was dropped, or more than one day of it
      if ((repeats && !dates.length) || length.days > 1 || (length.minutes ?? 0) > 1440) simplified.add(from);
    } catch {
      result.skipped += 1;
    }
  });

  const kept = underCap(found, today);
  const brought = new Set(kept.map((c) => c.from));
  result.events = kept.map((c) => c.event);
  result.capped = found.length > kept.length;
  result.skipped += new Set(found.map((c) => c.from).filter((from) => !brought.has(from))).size;
  result.simplified = [...simplified].filter((from) => brought.has(from)).length;
  return result;
}

/** Same title, date and time as one of `existing`. */
export const isDuplicate = (event: ImportedEvent, existing: CalendarEvent[]) =>
  existing.some((e) => sameAs(e) === sameAs(event));

/** The events not in the calendar yet, each once. */
export function newEvents(events: ImportedEvent[], existing: CalendarEvent[]): ImportedEvent[] {
  const seen = new Set(existing.map(sameAs));
  return events.filter((e) => {
    const key = sameAs(e);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
