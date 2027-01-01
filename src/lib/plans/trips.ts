/** The person's own trips: state in, state out. */
import { addDays, diffDays, formatDayMonth, fromKey, isDateKey } from "../dates";
import type { PlannerState, ToneKey, TripItem } from "../types";

export const TRIP_PICTURES = ["beach", "hills", "city", "race", "event"] as const;
export type TripPicture = (typeof TRIP_PICTURES)[number];

export const PICTURE_NAMES: Record<TripPicture, string> = {
  beach: "Beach", hills: "Hills", city: "City", race: "Race", event: "Event",
};
const PICTURE_TONES: Record<TripPicture, ToneKey> = {
  beach: "sky", hills: "green", city: "violet", race: "coral", event: "pink",
};

export type Trip = TripItem & { picture?: string };

export const MAX_NIGHTS = 365;

/** What the form holds. `start` is the first day, `packing` one item per line. */
export interface TripDraft {
  title: string;
  location: string;
  start: string;
  nights: number;
  picture: TripPicture;
  packing: string;
}

/** The picture chosen, or for a trip saved before there was a choice the one its colour had. */
export function pictureOf(trip: Trip): TripPicture {
  if ((TRIP_PICTURES as readonly string[]).includes(trip.picture ?? "")) return trip.picture as TripPicture;
  if (/\b(race|run|marathon)\b/i.test(trip.title)) return "race";
  if (trip.tone === "sky" || trip.tone === "blue" || trip.tone === "coral") return "beach";
  if (trip.tone === "green") return "hills";
  return "city";
}

/** Which colouring of a scene a trip gets, so two trips with the same picture differ. */
export function sceneVariant(id: string): number {
  return (id.charCodeAt(id.length - 1) || 0) % 3;
}

export const tripStart = (state: PlannerState, trip: TripItem) => addDays(state.currentDate, trip.daysAway);

/** "10–17 Jan 2027", "30 Dec – 2 Jan 2027", or one day. */
export function tripDates(start: string, nights: number): string {
  const end = addDays(start, nights);
  const year = end.slice(0, 4);
  if (!nights) return `${formatDayMonth(end)} ${year}`;
  const from = start.slice(0, 7) === end.slice(0, 7) ? `${fromKey(start).getDate()}–` : `${formatDayMonth(start)} – `;
  return `${from}${formatDayMonth(end)} ${year}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The stored count, or for an older trip what its written dates span. */
export function nightsOf(trip: Trip): number {
  if (typeof trip.nights === "number" && trip.nights >= 0) return Math.round(trip.nights);
  const m = /^(\d{1,2})(?: ([A-Za-z]{3}))?\s*–\s*(\d{1,2}) ([A-Za-z]{3}) (\d{4})$/.exec(trip.dates.trim());
  if (!m) return 0;
  const endMonth = MONTHS.indexOf(m[4]);
  const startMonth = m[2] ? MONTHS.indexOf(m[2]) : endMonth;
  if (endMonth < 0 || startMonth < 0) return 0;
  const year = Number(m[5]);
  const days = (Date.UTC(year, endMonth, Number(m[3])) - Date.UTC(startMonth > endMonth ? year - 1 : year, startMonth, Number(m[1]))) / 86_400_000;
  return days > 0 && days <= MAX_NIGHTS ? days : 0;
}

export function draftOf(state: PlannerState, trip?: Trip): TripDraft {
  if (!trip) return { title: "", location: "", start: "", nights: 2, picture: "beach", packing: "" };
  return {
    title: trip.title,
    location: trip.location,
    start: tripStart(state, trip),
    nights: nightsOf(trip),
    picture: pictureOf(trip),
    packing: trip.packing.map((p) => p.text).join("\n"),
  };
}

/** What is wrong with the draft, or null. A new trip cannot start in the past. */
export function draftProblem(draft: TripDraft, today: string, isNew: boolean): string | null {
  if (!draft.title.trim()) return "Give it a name first.";
  if (!isDateKey(draft.start) || draft.start < "2020-01-01" || draft.start > "2099-12-31") {
    return "Pick the first day, with the year in full.";
  }
  if (isNew && draft.start < today) return "Pick today or a later day.";
  if (!Number.isInteger(draft.nights) || draft.nights < 0 || draft.nights > MAX_NIGHTS) {
    return `Nights is a number from 0 to ${MAX_NIGHTS}.`;
  }
  return null;
}

/** One item per line. A line that was there keeps its id, and so its tick. */
function packingFrom(text: string, before: TripItem["packing"], id: () => string): TripItem["packing"] {
  const left = [...before];
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const at = left.findIndex((p) => p.text === line);
      return at >= 0 ? left.splice(at, 1)[0] : { id: id(), text: line, done: false };
    });
}

/**
 * The list as the form now has it, plus the lines added elsewhere since it
 * opened: those were never shown in it, so leaving them out is not a delete.
 */
function mergedPacking(after: string, opened: string, live: TripItem["packing"], id: () => string): TripItem["packing"] {
  const shown = opened.split("\n").map((line) => line.trim()).filter(Boolean);
  const unseen = live.filter((p) => {
    const at = shown.indexOf(p.text);
    if (at < 0) return true;
    shown.splice(at, 1);
    return false;
  });
  const next = packingFrom(after, live, id);
  return [...next, ...unseen.filter((p) => !next.includes(p))];
}

export function addTrip(state: PlannerState, draft: TripDraft, tripId: string, itemId: () => string): PlannerState {
  if (state.trips.some((t) => t.id === tripId)) return state;
  const trip: Trip = {
    id: tripId,
    title: draft.title.trim(),
    location: draft.location.trim(),
    dates: tripDates(draft.start, draft.nights),
    daysAway: diffDays(state.currentDate, draft.start),
    nights: draft.nights,
    picture: draft.picture,
    tone: PICTURE_TONES[draft.picture],
    packing: packingFrom(draft.packing, [], itemId),
    budget: 0,
    saved: 0,
  };
  return { ...state, trips: [...state.trips, trip] };
}

const put = (state: PlannerState, trip: Trip): PlannerState => ({
  ...state,
  trips: state.trips.map((t) => (t.id === trip.id ? trip : t)),
});

/**
 * Writes only what was changed in the form, from `before` (what it opened with)
 * to `after`, so a change made elsewhere meanwhile is kept. Null when the trip
 * has gone or nothing changed. `undo` puts back just those fields.
 */
export function editTrip(
  state: PlannerState,
  tripId: string,
  before: TripDraft,
  after: TripDraft,
  itemId: () => string,
): { next: PlannerState; undo: (s: PlannerState) => PlannerState | null } | null {
  const trip: Trip | undefined = state.trips.find((t) => t.id === tripId);
  if (!trip) return null;
  const now = draftOf(state, trip);
  const patch: Partial<Trip> = {};
  const title = after.title.trim();
  if (title !== before.title.trim()) patch.title = title;
  if (after.location.trim() !== before.location.trim()) patch.location = after.location.trim();
  const moved = after.start !== before.start;
  const longer = after.nights !== before.nights;
  if (moved || longer) {
    const start = moved ? after.start : now.start;
    const nights = longer ? after.nights : now.nights;
    patch.daysAway = diffDays(state.currentDate, start);
    patch.nights = nights;
    patch.dates = tripDates(start, nights);
  }
  if (after.picture !== before.picture) {
    patch.picture = after.picture;
    patch.tone = PICTURE_TONES[after.picture];
  }
  if (after.packing !== before.packing) patch.packing = mergedPacking(after.packing, before.packing, trip.packing, itemId);
  const keys = Object.keys(patch) as (keyof Trip)[];
  if (!keys.length) return null;

  const oldStart = tripStart(state, trip);
  // The list is undone line by line: only what this save added or took away
  const had = new Map(trip.packing.map((p, i) => [p.id, i]));
  const kept = new Set((patch.packing ?? trip.packing).map((p) => p.id));
  const removed = trip.packing.filter((p) => !kept.has(p.id));
  const added = new Set([...kept].filter((id) => !had.has(id)));
  const packingBack = (live: TripItem["packing"]) => {
    const rank = (p: { id: string }) => had.get(p.id) ?? had.size;
    const stayed = live.filter((p) => !added.has(p.id));
    const gone = removed.filter((p) => !stayed.some((q) => q.id === p.id));
    return [...stayed, ...gone].sort((a, b) => rank(a) - rank(b));
  };
  const undo = (s: PlannerState) => {
    const live: Trip | undefined = s.trips.find((t) => t.id === tripId);
    if (!live) return null;
    const back: Record<string, unknown> = { ...live };
    for (const key of keys) {
      // The day may have turned since: the countdown is worked out from the date
      if (key === "daysAway") back[key] = diffDays(s.currentDate, oldStart);
      else if (key === "packing") back[key] = packingBack(live.packing);
      else if (trip[key] === undefined) delete back[key];
      else back[key] = trip[key];
    }
    return put(s, back as unknown as Trip);
  };
  return { next: put(state, { ...trip, ...patch }), undo };
}

export const removeTrip = (state: PlannerState, tripId: string): PlannerState =>
  state.trips.some((t) => t.id === tripId) ? { ...state, trips: state.trips.filter((t) => t.id !== tripId) } : state;

/** Puts a removed trip back where it stood. `trip` and `at` are from `from`, the planner it was removed from. */
export function restoreTrip(state: PlannerState, from: PlannerState, tripId: string): PlannerState {
  const at = from.trips.findIndex((t) => t.id === tripId);
  if (at < 0 || state.trips.some((t) => t.id === tripId)) return state;
  const trip = from.trips[at];
  const back = { ...trip, daysAway: diffDays(state.currentDate, tripStart(from, trip)) };
  return { ...state, trips: [...state.trips.slice(0, at), back, ...state.trips.slice(at)] };
}
