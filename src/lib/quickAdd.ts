/** Reads a Quick Add line. Pure: the store decides what to do with the result. */
import { addDays, formatDayMonth, formatWeekday, isDateKey, weekdayIndex } from "./dates";
import { formatMoney } from "./money";
import type { ExpenseItem, ViewId } from "./types";

export type QuickAddResult =
  | { kind: "task"; title: string; date?: string; duration?: string }
  | { kind: "event"; title: string; date: string; time?: string; durationMin?: number }
  | { kind: "expense"; label: string; amount: number; category: ExpenseItem["category"] }
  | { kind: "water"; glasses: number }
  | { kind: "reading"; pages: number }
  | { kind: "mood"; mood: 0 | 1 | 2 | 3 | 4 }
  | { kind: "goal"; title: string }
  | { kind: "habit"; name: string }
  | { kind: "note"; text: string }
  | { kind: "needs-input"; message: string };

const MAX_TITLE = 200;

const needs = (message: string): QuickAddResult => ({ kind: "needs-input", message });

/** Collapses spaces, drops dangling joining words and punctuation. */
function tidy(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .trim()
    // A cut-out date or time can leave its full stop or comma behind
    .replace(/\s+\.$/, "")
    .replace(/\s+([,.])(?=\s)/g, "$1")
    .replace(/^[-,;:·]+\s*|\s*[-,;:·]+$/g, "")
    .replace(/\s+(?:at|on|by|for|due|@)$/i, "")
    .trim()
    .slice(0, MAX_TITLE)
    .trim();
}

/* ---------- money ---------- */

/** "1,200" · "1,20,000" · "1.200,50" · "4.50" · "1,50" → number; anything unclear → null. */
export function parseNumber(raw: string): number | null {
  let t = raw.replace(/[.,]+$/, "");
  const comma = t.lastIndexOf(",");
  const dot = t.lastIndexOf(".");
  if (comma >= 0 && dot >= 0) {
    t = comma > dot ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  } else if (comma >= 0) {
    if (/^\d{1,3}(,\d{2,3})*,\d{3}$/.test(t)) t = t.replace(/,/g, "");
    else if (/^\d+,\d{1,2}$/.test(t)) t = t.replace(",", ".");
    else return null;
  } else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(t)) {
    t = t.replace(/\./g, "");
  }
  return /^(\d+(\.\d{1,2})?|\.\d{1,2})$/.test(t) ? Number(t) : null;
}

const DIGITS = String.raw`\d[\d.,]*|\.\d+`;
const SCALE = String.raw`k\b|\s*(?:thousand|lakhs?|lacs?|crores?|cr)\b`;
const NUM = String.raw`(${DIGITS})(${SCALE})?`;
// A typed $ is still read as an amount, so old habits do not lose an entry
const MARK = String.raw`(?:₹|\$|€|£|\brs\.?|\binr\b)`;
const WORD = String.raw`(?:rupees?\b|rs\b\.?|inr\b|bucks\b|dollars?\b|₹|\$|/-)`;
// "₹2L" is two lakh; with no mark before it, 2L is litres
const MARKED = new RegExp(String.raw`${MARK}\s*(${DIGITS})(${SCALE}|l\b)?(?:\s*/-)?|(?<![\w.,])${NUM}\s*${WORD}`, "i");

interface Found {
  amount: number;
  start: number;
  end: number;
}

function toAmount(digits: string, scale: string | undefined): number | null {
  const unit = scale?.trim()[0].toLowerCase();
  const times = !unit ? 1 : unit === "l" ? 1e5 : unit === "c" ? 1e7 : 1000;
  // "1.275 crore" has a decimal point, whereas "1.275" alone is 1,275
  const n = unit && /^\d+\.\d+$/.test(digits) ? Number(digits) : parseNumber(digits);
  if (n === null) return null;
  const amount = unit ? Math.round(n * times * 100) / 100 : n;
  return amount > 0 && amount < 1e12 ? amount : null;
}

// "-50", "₹-50", "-₹50" (but not the dash in "5-6" or "lunch - 50")
const NEGATIVE = /(?:^|[\s(])(?:-\s?(?:₹|\$|€|£|rs\.?\s?|inr\s?)\s?|(?:(?:₹|\$|€|£|\brs\.?|\binr)\s?)?-)\.?\d/i;
const REFUND = /\b(?:refund(?:ed)?|cashback|reimburse(?:d|ment)?)\b/i;
const NOT_SPEND = "Quick add only logs money spent, so a refund or minus amount is not saved.";
// Not a parcel that was received, nor medicine "got from Apollo"
const INCOME =
  /^(?!.*\b(?:parcel|order|courier|delivery|package|cod)\b).*(?:\b(?:received|credited|(?<!-)earned|paid me|income(?!\s+(?:tax|certificate)))\b|\bgot\s+(?:rs\.?|inr)?[^a-z]*\d[^a-z]*(?:rs\.?|rupees?|inr)?\s*\bfrom\b)/i;
const NOT_INCOME = "Quick add only logs money spent, so money received is not saved.";
const SPENT = /^(?:i\s+)?(?:spent|paid(?!\s+(?:leave|holiday|time off)))\b/i;
const GIVEN = /^(?:i\s+)?(?:spent|paid|gave|sent)\b/i;

/** An amount written with a currency mark or word. */
function markedAmount(text: string): Found | null {
  const m = MARKED.exec(text);
  if (!m) return null;
  const amount = toAmount(m[1] ?? m[3], m[1] ? m[2] : m[4]);
  return amount === null ? null : { amount, start: m.index, end: m.index + m[0].length };
}

/** Words after a number that make it a count or a measure, not a price. */
const UNIT = /^\s*(?:x\b|(?:coffees|teas|items?|tickets?|people|persons?|glasses|glass|pages?|kgs?|g\b|kms?|k\b|litres?|liters?|l\b|ml\b|days?|weeks?|months?|hours?|hrs?|h\b|minutes?|mins?|m\b|pcs|pieces|packs?|bottles?|cups?)(?![a-z]))/i;

/** A bare number, with times, dates and counts left out. For Expense mode and "spent 300 on lunch". */
function bareAmount(text: string): Found | null {
  let masked = dropRanges(text, (s) => "#".repeat(s.length));
  for (const pattern of [TIME_ALL, DATE_ALL, DURATION_ALL]) {
    masked = masked.replace(pattern, (s) => "#".repeat(s.length));
  }
  const found: (Found & { score: number })[] = [];
  for (const m of masked.matchAll(new RegExp(String.raw`(?<![\w.,#])${NUM}`, "gi"))) {
    const end = m.index + m[0].length;
    if (UNIT.test(masked.slice(end)) || /^(?:st|nd|rd|th)\b/i.test(masked.slice(end))) continue;
    const amount = toAmount(m[1], m[2]);
    if (amount === null) continue;
    // "300 for 2" and "20 at 5.30": how many and when. "2 dosa for 90" has the smaller number first
    const aside = /(?:\bfor|\d\s+at)\s+$/i.test(masked.slice(0, m.index)) && found.some((f) => f.amount > amount);
    const score = (/[.,]\d{2}$/.test(m[1]) ? 2 : 0) + (masked.slice(end).trim() === "" ? 1 : 0) - (aside ? 4 : 0);
    found.push({ amount, start: m.index, end, score });
  }
  // Ties go to the later number: "2 dosa 90"
  return found.reduce<(Found & { score: number }) | null>((best, f) => (!best || f.score >= best.score ? f : best), null);
}

const CATEGORY_WORDS: [ExpenseItem["category"], string][] = [
  ["Transport", "uber|ola|lyft|rapido|taxi|cab|auto|rickshaw|metro|bus|train|flight|fuel|petrol|diesel|parking|toll"],
  ["Home", "rent|electricity|internet|wifi|broadband|water bill|gas|maintenance|furniture|repair|plumber|maid"],
  ["Health", "pharmacy|medicine|meds|doctor|dentist|clinic|hospital|gym|yoga"],
  ["Fun", "movie|cinema|netflix|spotify|concert|game|bar|party"],
  ["Shopping", "shopping|shoes|clothes|shirt|dress|amazon|flipkart|myntra|gift"],
];

function categoryOf(label: string): ExpenseItem["category"] {
  const lower = label.toLowerCase();
  return CATEGORY_WORDS.find(([, words]) => new RegExp(`\\b(?:${words})s?\\b`).test(lower))?.[0] ?? "Food";
}

function expense(text: string, found: Found, todayKey: string): QuickAddResult {
  if (NEGATIVE.test(text) || REFUND.test(text)) return needs(NOT_SPEND);
  // The amount is taken out first, so it is never read as part of a date or time
  const without = text.slice(0, found.start) + " " + text.slice(found.end);
  // "Maid salary" and "Salary to maid" are spending, a salary on its own is not
  const salary = new RegExp(`^(?:(?:got|my|the|monthly|${MONTH})\\s+)*salary(?:\\s+(?:from\\b.*|for\\s+${MONTH}|came|today))?$`, "i");
  if (!GIVEN.test(text) && (INCOME.test(text) || salary.test(tidy(without)))) return needs(NOT_INCOME);
  const day = readDate(without, todayKey);
  if (/\b(?:yesterday|last night|ago)\b/i.test(without) || (day.date && day.date !== todayKey)) {
    // A day that has gone by reads as next year's, so say what we can do
    return needs("Spending can only be logged for today. Leave the date out to log it today.");
  }
  const label = tidy(
    dropRanges(day.rest, () => " ")
      .replace(TIME_ALL, " ")
      .replace(new RegExp(TIME_DOT, "gi"), " ")
      .trim()
      .replace(SPENT, "")
      .replace(/^\s*(?:on|for)\b/i, "")
  );
  return { kind: "expense", label: label || "Quick spend", amount: found.amount, category: categoryOf(label) };
}

/* ---------- dates, times, durations ---------- */

const MONTH_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const DAY_NAMES = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const LEAD = String.raw`(?:\b(?:on|by|due)\s+)?`;

// From 2020 on, so "26 Dec 2000" can still be an amount in Expense mode
const YEAR = String.raw`(?:,?\s*\b(20[2-9]\d)\b)?`;

const DAY_MONTH = String.raw`${LEAD}\b(\d{1,2})(?:st|nd|rd|th)?\s+(${MONTH})\b${YEAR}`;
const MONTH_DAY = String.raw`${LEAD}\b(${MONTH})\s+(\d{1,2})(?:st|nd|rd|th)?\b${YEAR}`;
const RELATIVE = String.raw`${LEAD}\b((?:the\s+)?day\s+after\s+(?:tomorrow|tmrw)|today|tonight|tomorrow|tmrw|this(?=\s+(?:morning|afternoon|evening)\b))\b(?:\s+(?:morning|afternoon|evening|night)\b)?`;
// "sat", "sun" and "wed" are words too, so on their own they need a time after them
const SHORT_DAY = "mon|tues?|wed|thu(?:rs?)?|fri|sat|sun";
const WEEKDAY = String.raw`(?:\b(?:on|by|due|next|this)\s+(${SHORT_DAY})\b|(?:\b(?:on|by|due|next|this)\s+)?\b(${DAY_NAMES.join("|")})\b|\b(mon|tues?|thu(?:rs?)?|fri|(?:wed|sat|sun)(?=,?\s+(?:(?:at\s+|@\s*)\d|\d{1,2}(?:[.:][0-5]\d)?\s*[ap]\.?m\b|\d{1,2}:[0-5]\d|(?:at\s+)?noon\b)))\b)`;
const MORE_DAYS = new RegExp(String.raw`^\s*(?:[-–/,&+]|(?:and|or|to)\b)?\s*(?:${SHORT_DAY}|${DAY_NAMES.join("|")})\b`, "i");

// Day first. With no year and nothing like "on" before it, a dash reads as a range ("5-6 pm")
// and a measure after it as a fraction ("1/2 cup")
const NUMERIC = String.raw`(?:\b(on|by|due)\s+)?(?<![\d./₹$-])\b(\d{1,2})([/-])(\d{1,2})(?:[/-](\d{4}))?(?![\d/-]|\.\d)`;
const MEASURE = /^\s*(?:cups?|kgs?|g\b|ml\b|l\b|litres?|liters?|hours?|hrs?|price|off\b|portions?|plates?|dozen|glass(?:es)?|tsp|tbsp|inch(?:es)?|km\b|pages?|[ap]\.?m\b)/i;
const DATE_ALL = new RegExp(`${DAY_MONTH}|${MONTH_DAY}|${NUMERIC}`, "gi");

// "5.10pm" is ten past five, so a match never starts at its "10pm"
const TIME_SUFFIXED = String.raw`(?:(?:\bat|@)\s*)?(?<!\d[.:])\b(\d{1,2})(?:[.:]([0-5]\d))?\s*([ap])\.?m\b\.?`;
const TIME_COLON = String.raw`(?:(?:\bat|@)\s*)?\b([01]?\d|2[0-3]):([0-5]\d)\b`;
// Not in TIME_ALL: in Expense mode "at 4.50" can be the price
const TIME_DOT = String.raw`(?:\bat|@)\s*([01]?\d|2[0-3])\.([0-5]\d)(?![.,:]?\d|\s*(?:%|per\s?cent))`;
const TIME_AT = String.raw`(?:\bat|@)\s*(\d{1,2})(?!\d|[.,:]\d)`;
const TIME_NOON = String.raw`(?:\bat\s+)?\bnoon\b`;
const TIME_ALL = new RegExp(`${TIME_SUFFIXED}|${TIME_COLON}|${TIME_AT}|${TIME_NOON}`, "gi");

const HOUR = String.raw`(\d{1,2})(?:[.:]([0-5]\d))?\s*(?:([ap])\.?m\b\.?)?`;
// "6-7pm" · "10:00-11:30" · "from 3 to 5"
const RANGE = new RegExp(
  String.raw`(?:(\bfrom|\bbetween|\bat|@)\s*)?(?<![\d.,:/₹$€£-])\b${HOUR}\s*(?:[-–—]|\b(?:to|till|until)\b)\s*${HOUR}(?![\d/:-]|\.\d)`,
  "gi"
);
/** An am, pm or colon makes a pair of numbers a time without looking further. */
const CLEAR = /\d\s*[ap]\.?m\b|:/i;
const dropRanges = (text: string, fill: (range: string) => string) =>
  text.replace(RANGE, (s) => (CLEAR.test(s) ? fill(s) : s));

const DURATION = String.raw`(?<!\bin\s)(?:\bfor\s+)?(?<![\d.,:])\b(?:(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)(?:\s*(\d+)\s*(?:minutes?|mins?|m))?|(\d+)\s*(?:minutes?|mins?|m))(?![a-z\d])`;
const DURATION_ALL = new RegExp(DURATION, "gi");

interface When {
  /** The text with the date words removed. */
  rest: string;
  date?: string;
}

function readDate(text: string, todayKey: string): When {
  const cut = (m: RegExpExecArray) => text.slice(0, m.index) + " " + text.slice(m.index + m[0].length);

  for (const [source, dayAt, monthAt] of [[DAY_MONTH, 1, 2], [MONTH_DAY, 2, 1]] as const) {
    const m = new RegExp(source, "i").exec(text);
    if (!m) continue;
    const month = MONTH_NAMES.indexOf(m[monthAt].slice(0, 3).toLowerCase()) + 1;
    const inYear = (year: number) =>
      `${year}-${String(month).padStart(2, "0")}-${m[dayAt].padStart(2, "0")}`;
    const year = Number(m[3] ?? todayKey.slice(0, 4));
    let date = inYear(year);
    if (!m[3] && (date < todayKey || !isDateKey(date))) date = inYear(year + 1);
    if (isDateKey(date)) return { rest: cut(m), date };
  }

  // "Meeting 10-11 tomorrow": with the day named elsewhere, a pair with a dash is something else
  const unpaired = text.replace(new RegExp(NUMERIC, "gi"), (all, lead, _day, separator, _month, year) =>
    !lead && !year && separator === "-" ? " " : all
  );
  const named = unpaired !== text && readDate(unpaired, todayKey).date !== undefined;

  for (const m of text.matchAll(new RegExp(NUMERIC, "gi"))) {
    const [all, lead, day, separator, month, year] = m;
    // "24/7" is left out because month 7 of day 24 is a real date
    if (!lead && !year && (all === "24/7" || (separator === "-" && !(day.length > 1 || month.length > 1)))) continue;
    if (!lead && !year && MEASURE.test(text.slice(m.index + all.length))) continue;
    if (!lead && !year && separator === "-" && Number(day) <= 12 && named) continue;
    const inYear = (y: number) => `${y}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    const now = Number(todayKey.slice(0, 4));
    let date = inYear(year ? Number(year) : now);
    if (!year && (date < todayKey || !isDateKey(date))) date = inYear(now + 1);
    if (isDateKey(date)) return { rest: cut(m), date };
  }

  const relative = new RegExp(RELATIVE, "i").exec(text);
  if (relative) {
    const word = relative[1].toLowerCase();
    const ahead = /\bafter\b/.test(word) ? 2 : word.startsWith("tom") || word === "tmrw" ? 1 : 0;
    return { rest: cut(relative), date: addDays(todayKey, ahead) };
  }

  const later = new RegExp(String.raw`(?<!\b(?:once|twice|times|steps|pages)\s)\bin\s+${COUNT}\s+(day|week)s?\b(?:['’]?s?\s+time\b)?`, "i").exec(text);
  const days = later ? countOf(later[1]) * (later[2].toLowerCase() === "week" ? 7 : 1) : 0;
  if (later && days <= 3660) return { rest: cut(later), date: addDays(todayKey, days) };

  // "every Monday" and "Mon-Fri" stay in the title: repeating is not something we can set up
  const weekday = new RegExp(WEEKDAY, "i").exec(text);
  if (weekday) {
    const name = (weekday[1] ?? weekday[2] ?? weekday[3]).slice(0, 3).toLowerCase();
    const target = DAY_NAMES.findIndex((d) => d.startsWith(name));
    const ahead = (target - weekdayIndex(todayKey) + 7) % 7 || 7;
    const repeats =
      /\bevery\s+$/i.test(text.slice(0, weekday.index)) || MORE_DAYS.test(text.slice(weekday.index + weekday[0].length));
    return { rest: repeats ? text : cut(weekday), date: addDays(todayKey, ahead) };
  }
  return { rest: text };
}

// What a bare pair may stand after or before when it means hours, unlike "chapters 3-4" and "10-12 eggs"
const COUNTED =
  /\b(?:chapters?|ch|pages?|pgs?|pp?|questions?|qs?|slides?|units?|lessons?|exercises?|problems?|episodes?|eps?|levels?|sections?|parts?|steps?|sets?|verses?|rows?|rooms?|flats?|floors?|ages?|aged|vol(?:ume)?s?|versions?|modules?|rounds?|lectures?|assignments?|labs?|seasons?|ex|sums?|tables?|tasks?|invoices?|bugs?|prs?|drafts?|psalms?|weeks?|days?|grades?|sizes?|nos?|numbers?|items?|topics?|scored?|won|lost|on|by|due)\.?\s*$/i;
const JOINED = new RegExp(
  String.raw`^\s*(?:$|[,.;:!?()]|\d|(?:with|at|in|on|for|and|by|then|this|next|every|the|today|tonight|tomorrow|tmrw|day\s+after|morning|afternoon|evening|night|${SHORT_DAY}|${DAY_NAMES.join("|")})\b)`,
  "i"
);
// "10-12 Jan" and "Jan 10-12" are days; "26 Dec 6-9" is not
const BEFORE_MONTH = new RegExp(String.raw`^\s*(?:st|nd|rd|th)?\s*${MONTH}\b`, "i");
const AFTER_MONTH = new RegExp(String.raw`(?<!\d(?:st|nd|rd|th)?\s+)\b${MONTH}\s+$`, "i");
// "Wed 10-1": a word like "wed" is a day here too
const AFTER_DAY = new RegExp(String.raw`\b(?:${SHORT_DAY})\s+$`, "i");

/** Turns "Gym 6-7pm" into "Gym at 6:00pm" and 60 minutes. Null when no pair of numbers means hours. */
function readRange(text: string, picked: boolean, todayKey: string): { rest: string; minutes: number } | null {
  // "Move meeting from 3 to 5" names an old and a new time
  if (/^(?:(?:move|reschedule|postpone|prepone|change|push|raise|increase|reduce|upgrade)\b|shift\s+(?!\d|from\b))/i.test(text)) return null;
  for (const m of text.matchAll(RANGE)) {
    const [all, lead, h1, m1, a1, h2, m2, a2] = m;
    const [from, to] = [Number(h1), Number(h2)];
    if (from > (a1 ? 12 : 23) || to > (a2 ? 12 : 23) || (a1 && !from) || (a2 && !to)) continue;
    const before = text.slice(0, m.index);
    const after = text.slice(m.index + all.length);

    const at = (hour: number, minute: string | undefined, half?: string) =>
      (half ? (hour % 12) + (half.toLowerCase() === "p" ? 12 : 0) : hour) * 60 + Number(minute ?? 0);
    const end = at(to, m2, a2);
    const full = from > 12 || to > 12 || h1.startsWith("0"); // already on the 24-hour clock
    let start = a1 || full ? at(from, m1, a1) : undefined;
    if (start === undefined && a2) {
      // "6-7pm" starts in the evening too, "11-1pm" in the morning
      start = at(from, m1, a2);
      if (start >= end) start = (start + 720) % 1440;
    }
    // With only the start known, or neither, the end is the next time that hour comes round
    const lap = a2 || full ? 1440 : 720;
    const minutes = (((end - (start ?? at(from, m1))) % lap) + lap) % lap || lap;

    if (!a1 && !a2 && minutes > 720) continue;
    if (!CLEAR.test(all)) {
      const others = `${before} ${after}`;
      if (others.search(TIME_ALL) >= 0) continue; // the line has its own time
      const named =
        picked || (lead && /at|@/i.test(lead)) || EVENING.test(text) || MORNING.test(text) ||
        AFTER_DAY.test(before) || readDate(others, todayKey).date;
      const alone = JOINED.test(after) || !readDate(before, todayKey).rest.trim();
      if (!named || !alone || minutes > 600) continue;
      if (COUNTED.test(before) || BEFORE_MONTH.test(after) || AFTER_MONTH.test(before)) continue;
    }
    // "9-5" is a working day, also when 9 has gone by
    if (start === undefined && from >= 8 && from < 12 && (to < from || to === 12) && !EVENING.test(text) && !LATE.test(text)) {
      start = at(from, m1);
    }
    const written =
      start === undefined
        ? `${from}:${m1 ?? "00"}`
        : `${Math.floor(start / 60) % 12 || 12}:${String(start % 60).padStart(2, "0")}${start < 720 ? "am" : "pm"}`;
    return { rest: `${before} at ${written} ${after}`, minutes };
  }
  return null;
}

interface Clock {
  rest: string;
  min?: number;
  /** "at 6" with no am or pm: the hour was our reading of it. */
  bare?: boolean;
  /** "tonight at 1": after midnight, so the day after the one named. */
  small?: boolean;
}

/** Say which half of the day a bare hour is in. Buying breakfast or booking a dinner table is not having it. */
const MORNING = /\bmorning\b/i;
const EVENING = /\b(?:evening|afternoon|tonight|night)\b/i;
const EARLY = /^(?!(?:buy|get|order|shop|plan|book|call)\b).*\b(?:breakfast|wake|waking|sunrise(?!\s+(?:hospital|apartments?)))\b/i;
const LATE = /^(?!(?:buy|get|order|shop|plan|book|call|cancel|make)\b).*\b(?:dinner|supper)\b/i;
// "tomorrow night" and "at 1 night", but not "night cream" or "night shift"
const NIGHT = /(?:\b(?:at|today|tomorrow|tmrw|(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?)|\d(?:\s*[ap]\.?m\.?)?)\s+night\b/i;

/**
 * A bare hour means the next sensible one: 1–7 is the afternoon or evening,
 * 8–11 the morning (evening if only that is still ahead today), 12 is noon.
 * At night, 12 and 1–4 are the small hours.
 */
function readTime(
  text: string,
  line: string, // the whole line, for "morning" or "tonight" already cut with the date
  todayKey: string,
  date: string | undefined,
  nowMin: number
): Clock {
  const morning = MORNING.test(line);
  const evening = EVENING.test(line);
  const tonight = /\btonight\b/i.test(line);
  const night = tonight || NIGHT.test(line);
  const cut = (m: RegExpExecArray) => text.slice(0, m.index) + " " + text.slice(m.index + m[0].length);

  const suffixed = new RegExp(TIME_SUFFIXED, "i").exec(text);
  if (suffixed) {
    const hour = Number(suffixed[1]);
    if (hour >= 1 && hour <= 12) {
      const pm = suffixed[3].toLowerCase() === "p";
      const min = ((hour % 12) + (pm ? 12 : 0)) * 60 + Number(suffixed[2] ?? 0);
      return { rest: cut(suffixed), min, small: tonight && min < 5 * 60 };
    }
  }

  const read = (m: RegExpExecArray, hour: number, minute: number): Clock => {
    // 0, 13–23 and "06:30" are already on the 24-hour clock
    if (hour === 0 || hour > 12 || m[1].startsWith("0")) {
      return { rest: cut(m), min: hour * 60 + minute, small: tonight && hour < 5 };
    }
    const small = !morning && night && (hour === 12 || hour <= 4);
    const passed = (h: number) => (date ?? todayKey) === todayKey && h * 60 + minute <= nowMin;
    let h = hour;
    if (morning || small) h = hour % 12;
    else if (evening) h = hour === 12 ? 12 : hour + 12;
    else if (hour < 12 && EARLY.test(line)) h = hour;
    else if (hour <= 7 || (hour <= 10 && LATE.test(line))) h = hour + 12;
    else if (hour < 12 && passed(hour) && !passed(hour + 12)) h = hour + 12;
    return { rest: cut(m), min: h * 60 + minute, bare: true, small };
  };

  const colon = new RegExp(TIME_COLON, "i").exec(text) ?? new RegExp(TIME_DOT, "i").exec(text);
  if (colon) return read(colon, Number(colon[1]), Number(colon[2]));
  const at = new RegExp(TIME_AT, "i").exec(text);
  if (at && Number(at[1]) <= 23) return read(at, Number(at[1]), 0);
  const noon = new RegExp(TIME_NOON, "i").exec(text);
  if (noon) return { rest: cut(noon), min: 12 * 60 };
  return { rest: text };
}

function readDuration(text: string): { rest: string; minutes?: number } {
  const m = new RegExp(DURATION, "i").exec(text);
  if (!m) return { rest: text };
  const minutes = Math.round(Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0) + Number(m[3] ?? 0));
  if (minutes < 1 || minutes > 24 * 60) return { rest: text };
  return { rest: text.slice(0, m.index) + " " + text.slice(m.index + m[0].length), minutes };
}

const formatMinutes = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
};
const clockText = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

const NO_TITLE = "What is it? Add a few words.";

function planned(text: string, as: "task" | "event" | "auto", todayKey: string, nowMin: number): QuickAddResult {
  // A task keeps its hours in its name
  const range = as === "task" ? null : readRange(text, as === "event", todayKey);
  const duration = readDuration(range?.rest ?? text);
  const minutes = range?.minutes ?? duration.minutes;
  const day = readDate(duration.rest, todayKey);
  const clock = readTime(day.rest, text, todayKey, day.date, nowMin);
  const kind = as === "auto" ? (clock.min === undefined ? "task" : "event") : as;

  if (kind === "task") {
    // A task has no time of day, so a typed time stays in its name
    const title = tidy(day.rest);
    if (!title) return needs(NO_TITLE);
    return {
      kind,
      title,
      ...(day.date && { date: day.date }),
      ...(minutes && { duration: formatMinutes(minutes) }),
    };
  }

  const title = tidy(clock.rest);
  if (!title) return needs(NO_TITLE);
  let date = day.date ?? todayKey;
  const passed = date === todayKey && clock.min !== undefined && clock.min < nowMin;
  // A time that has passed, with no day named, means tomorrow
  if (clock.small ? passed || date !== todayKey : passed && !day.date) date = addDays(date, 1);
  return {
    kind,
    title,
    date,
    ...(clock.min !== undefined && { time: clockText(clock.min) }),
    ...(minutes && { durationMin: minutes }),
  };
}

/* ---------- water, reading, mood ---------- */

const NUMBER_WORDS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const COUNT = `(\\d+|an?|${NUMBER_WORDS.join("|")})`;
const countOf = (word: string) =>
  /^\d+$/.test(word) ? Number(word) : /^an?$/i.test(word) ? 1 : NUMBER_WORDS.indexOf(word.toLowerCase()) + 1;

const WATER_LINE = new RegExp(
  `^(?:i\\s+)?(?:(?:drank|drink|had|log|logged)\\s+)?${COUNT}\\s*glass(?:es)?(?:\\s+of\\s+water)?(?:\\s+today)?[.!]?$`,
  "i"
);
const DRANK_WATER = /^(?:i\s+)?(?:drank|had|log|logged)\s+(?:some\s+)?water(?:\s+today)?[.!]?$/i;
const READ_LINE = /^(?:i\s+)?(?:(?:read|log|logged)\s+)?(\d+)\s*(?:pages?|pgs?)(?:\s+(?:of|from)\s+.+?)?(?:\s+today)?[.!]?$/i;

function water(glasses: number): QuickAddResult {
  return glasses >= 1 && glasses <= 12 ? { kind: "water", glasses } : needs("How many glasses? Use 1 to 12.");
}

function reading(pages: number): QuickAddResult {
  return pages >= 1 && pages <= 5000 ? { kind: "reading", pages } : needs("How many pages did you read?");
}

// "not", "not feeling very", "don't feel that"
const NOT = String.raw`(?:\bnot|n['’]t)\s+(?:(?:feel(?:ing)?|so|too|very|that|really|all)\s+)*`;
const MOODS: [0 | 1 | 2 | 3 | 4, RegExp][] = [
  // "not bad" and "not great" are checked before "bad" and "great"
  [2, new RegExp(`${NOT}(?:bad|low|sad|down|tired|rough|awful|terrible|horrible)\\b`, "i")],
  [1, new RegExp(`${NOT}(?:great|amazing|good|happy|nice|fine|well|okay|ok|alright)\\b`, "i")],
  [1, /\b(?:low|sad|meh|tired|down)\b/i],
  [0, /\b(?:rough|awful|terrible|bad|horrible)\b/i],
  [4, /\b(?:great|amazing|fantastic|awesome|wonderful)\b/i],
  [3, /\b(?:good|happy|nice|fine)\b/i],
  [2, /\b(?:okay|ok|alright|so[- ]so)\b/i],
];

function mood(text: string): QuickAddResult {
  const hit = MOODS.find(([, pattern]) => pattern.test(text));
  return hit ? { kind: "mood", mood: hit[0] } : needs("How do you feel? Try great, good, okay, low or rough.");
}

/* ---------- entry ---------- */

export function parseQuickAdd(raw: string, mode: string, todayKey: string, nowMin: number): QuickAddResult {
  const text = raw.replace(/\s+/g, " ").trim();
  if (!text) return needs("Type something to add.");

  const note = () => {
    const body = text.replace(/^note\s*:\s*/i, "").trim();
    return body ? ({ kind: "note", text: body.slice(0, 1000) } as const) : needs("Write the note after “Note:”.");
  };
  const goal = () => {
    const title = tidy(text.replace(/^goal\s*:\s*/i, ""));
    return title ? ({ kind: "goal", title } as const) : needs("Name the goal in a few words.");
  };

  // A picked mode always wins
  switch (mode) {
    case "Note":
      return note();
    case "Goal":
      return goal();
    case "Habit": {
      const name = tidy(text);
      return name ? { kind: "habit", name } : needs("Name the habit in a few words.");
    }
    case "Task":
      return planned(text, "task", todayKey, nowMin);
    case "Event":
      return planned(text, "event", todayKey, nowMin);
    case "Expense": {
      const found = markedAmount(text) ?? bareAmount(text);
      if (NEGATIVE.test(text)) return needs(NOT_SPEND);
      return found ? expense(text, found, todayKey) : needs("How much was it? Add an amount, like ₹250.");
    }
    case "Health": {
      const count = new RegExp(`\\b${COUNT}\\s*glass`, "i").exec(text) ?? /^(\d+)$/.exec(text);
      if (count) return water(countOf(count[1]));
      return /\b(?:water|glass)\b/i.test(text) ? water(1) : needs("Health logs water. Try “2 glasses”.");
    }
    case "Reading": {
      const count = /(\d+)\s*(?:pages?|pgs?)\b/i.exec(text) ?? /^(?:read\s+)?(\d+)$/i.exec(text);
      return count ? reading(Number(count[1])) : needs("How many pages? Try “20 pages”.");
    }
    case "Mood":
      return mood(text);
  }

  if (/^note\s*:/i.test(text)) return note();
  if (/^goal\s*:/i.test(text)) return goal();
  const drank = WATER_LINE.exec(text);
  if (drank) return water(countOf(drank[1]));
  if (DRANK_WATER.test(text)) return water(1);
  const read = READ_LINE.exec(text);
  if (read) return reading(Number(read[1]));
  if (/^(?:i(?:['’]m| am)?\s+)?(?:feeling|feel|felt)\b|^mood\b/i.test(text)) return mood(text);
  // "Not feeling great" is a mood, "Not feeling well, call the doctor at 5" is a plan
  const down = /^(?:i(?:['’]m| am)?\s+)?(?:not|do not|don['’]t)\s+feel(?:ing)?\b[^,.;:-]*[.!]?$/i.test(text) ? mood(text) : null;
  if (down?.kind === "mood") return down;
  // A minus amount is not a spend, and not worth filing as a task either. "10am -1pm" has no minus
  if (NEGATIVE.test(readRange(text, false, todayKey)?.rest ?? text)) return needs(NOT_SPEND);
  let spent = markedAmount(text);
  if (!spent && SPENT.test(text)) {
    // "spent 5 on chai" is money, "paid 2 bills" and "spent 3 nights in Goa" are not
    const said = bareAmount(text);
    // The amount comes right after the verb or ends the line: "paid invoice 4512" names no price
    const lead = said ? text.slice(0, said.start) : "";
    const first = lead.replace(SPENT, "").trim() === "";
    const last = said && !text.slice(said.end).trim() && !/\b(?:no|number|invoice|via|in|at|to|of|class|room)\.?\s*$/i.test(lead);
    if (said && (first ? said.amount >= 20 || JOINED.test(text.slice(said.end)) : last && said.amount >= 20)) spent = said;
  }
  if (spent) {
    // Money still to be paid is something to do, not something spent
    const toDo = /^(?:pay|send|give|buy|book|collect|return|transfer)\b/i.test(text);
    const later = readDate(text, todayKey).date;
    if (!(toDo && later && later > todayKey)) return expense(text, spent, todayKey);
  }
  if (/^[\d\s.,:]+$/.test(text)) {
    return needs("Just a number. Say what it is for, or pick Expense.");
  }
  return planned(text, "auto", todayKey, nowMin);
}

type Added = Exclude<QuickAddResult, { kind: "needs-input" }>;

const dayName = (key: string) => `${formatWeekday(key).slice(0, 3)} ${formatDayMonth(key)}`;

/** Where an entry is going, for the line beside "Add …" in search. */
export function destination(read: Added, todayKey: string): string {
  switch (read.kind) {
    case "task":
      return !read.date || read.date === todayKey ? "Today · Today's list" : `${dayName(read.date)} · Tasks`;
    case "event":
      return `${read.date === todayKey ? "Today" : dayName(read.date)}${read.time ? ` ${read.time}` : ""} · Calendar`;
    case "expense":
      return `Money · ${formatMoney(read.amount)}`;
    case "water":
      return "Health · Water";
    case "reading":
      return "Library · Reading";
    case "mood":
      return "Journal · Mood";
    case "goal":
      return "Plans · Goals";
    case "habit":
      return "Today · Habits";
    case "note":
      return "Day notes";
  }
}

/** What Quick add says once it has added something, and the page "Open" goes to. */
export function receipt(
  read: Added,
  todayKey: string,
  /** Why nothing could be logged: the day's glasses are full, or no book is being read. */
  blocked: { water?: boolean; reading?: boolean } = {},
): { text: string; open: ViewId | "notes" } {
  switch (read.kind) {
    case "task":
      return !read.date || read.date === todayKey
        ? { text: `${read.title} is on today's list.`, open: "today" }
        : { text: `${read.title} is set for ${dayName(read.date)}.`, open: "calendar" };
    case "event":
      return {
        text: `${read.title} is on ${dayName(read.date)}${read.time ? ` at ${read.time}` : ""}.`,
        open: "calendar",
      };
    case "expense":
      return { text: `${formatMoney(read.amount)} for ${read.label} is in Money.`, open: "money" };
    case "water":
      return {
        text: blocked.water
          ? "Already at 12 glasses today."
          : `${read.glasses} ${read.glasses === 1 ? "glass" : "glasses"} of water logged.`,
        open: "health",
      };
    case "reading":
      return {
        text: blocked.reading
          ? "Nothing logged. Start a book in the Library first."
          : `${read.pages} ${read.pages === 1 ? "page" : "pages"} logged.`,
        open: "library",
      };
    case "mood":
      return { text: "Your mood is saved.", open: "journal" };
    case "goal":
      return { text: `${read.title} is on your goals.`, open: "plans" };
    case "habit":
      return { text: `${read.name} is on your habits.`, open: "today" };
    case "note":
      return { text: "Saved to Day notes.", open: "notes" };
  }
}
