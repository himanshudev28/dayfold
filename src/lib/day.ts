/** Pure day logic: no React, no storage. */
import { billOn, togglePaid } from "./bills";
import { addDays, diffDays, formatDayMonth, monthKey, weekKeys, weekdayIndex } from "./dates";
import { creditTaskFocus } from "./today/credit";
import type { TaskItem, BirthdayItem, DayRecord, ExpenseItem, HabitItem, PlannerState, Run } from "./types";

declare module "./types" {
  interface HabitItem {
    /** The run before a gap, kept so that filling the gap joins the two again. */
    oldRun?: Run;
  }
}

export const EMPTY_GRATITUDE = ["", "", ""];
const EMPTY_PLATE = { vegetables: 0, protein: 0, grains: 0, fruit: 0 };
export const SPEND_CATEGORY_IDS: ExpenseItem["category"][] = [
  "Food",
  "Transport",
  "Fun",
  "Home",
  "Health",
  "Shopping",
];

export function blankRecord(date: string): DayRecord {
  return {
    date,
    tasks: [],
    blocks: [],
    habitsDone: [],
    notes: [],
    focusSessions: 0,
    focusMinutes: 0,
    flowers: 0,
    mood: null,
    waterGlasses: 0,
    steps: 0,
    sleepBedMin: null,
    sleepWakeMin: null,
    plate: { ...EMPTY_PLATE },
    exerciseSets: {},
    expenses: [],
    gratitude: [...EMPTY_GRATITUDE],
  };
}

/**
 * A streak is kept as the run the user last made, so that moving the clock
 * forward and back again cannot wipe it.
 */
export function runOf(run: Run | undefined, streak: number, doneToday: boolean, today: string): Run | undefined {
  if (run) return run;
  return streak > 0 ? { n: streak, on: doneToday ? today : addDays(today, -1) } : undefined;
}

/** A run counts while its last day is today, yesterday, or later (clock set back). */
export const runLength = (run: Run | undefined, today: string) =>
  run && run.on >= addDays(today, -1) ? run.n : 0;

const hasText = (lines: string[]) => lines.some((g) => g.trim());

const firstDay = (run: Run) => addDays(run.on, 1 - run.n);
const covers = (run: Run, date: string) => date >= firstDay(run) && date <= run.on;

export const habitRun = (h: HabitItem, today: string) => runOf(h.run, h.streak, h.doneToday, today);
export const gratitudeRun = (s: PlannerState) =>
  runOf(s.gratitudeRun, s.gratitudeStreak, hasText(s.gratitude), s.currentDate);

export function saveGratitudeFor(state: PlannerState, lines: string[]): PlannerState {
  // Counts once a day: on the first save with something in it
  if (!hasText(lines) || hasText(state.gratitude)) return { ...state, gratitude: lines };
  const n = state.gratitudeStreak + 1;
  return { ...state, gratitude: lines, gratitudeStreak: n, gratitudeRun: { n, on: state.currentDate } };
}

/** The record for `state.currentDate`, built from the top-level "today" fields. */
export function buildDayRecord(state: PlannerState): DayRecord {
  const i = weekdayIndex(state.currentDate);
  const sleptToday = state.sleepSetOn === state.currentDate;
  return {
    ...(state.waterLastTime ? { waterLastTime: state.waterLastTime } : {}),
    date: state.currentDate,
    tasks: state.tasks.filter((t) => t.done),
    blocks: state.blocks,
    habitsDone: state.habits.filter((h) => h.days[i] || h.doneToday).map((h) => h.id),
    notes: state.notes,
    focusSessions: state.focusSessionsDone,
    focusMinutes: state.focusMinutesToday,
    flowers: state.gardenFlowers[i] ?? 0,
    mood: state.todayMood,
    waterGlasses: state.waterGlasses,
    steps: state.steps,
    sleepBedMin: sleptToday ? state.sleepBedMin : null,
    sleepWakeMin: sleptToday ? state.sleepWakeMin : null,
    plate: state.plate,
    exerciseSets: Object.fromEntries(state.exercises.map((e) => [e.id, e.sets])),
    expenses: state.expenses,
    gratitude: state.gratitude,
  };
}

export function recordFor(state: PlannerState, key: string): DayRecord | null {
  if (key === state.currentDate) return buildDayRecord(state);
  return state.days[key] ?? null;
}

/** Mon..Sun of the current week; days still to come are null. */
export function weekRecords(state: PlannerState): (DayRecord | null)[] {
  return weekKeys(state.currentDate).map((k) => (k > state.currentDate ? null : recordFor(state, k)));
}

export function monthSpend(state: PlannerState, month: string) {
  const byCategory = Object.fromEntries(
    SPEND_CATEGORY_IDS.map((c) => [c, state.monthBaseline[month]?.[c] ?? 0]),
  ) as Record<ExpenseItem["category"], number>;
  const add = (items: ExpenseItem[]) => {
    for (const e of items) byCategory[e.category] = (byCategory[e.category] ?? 0) + e.amount;
  };
  for (const [key, record] of Object.entries(state.days)) {
    if (key !== state.currentDate && monthKey(key) === month) add(record.expenses);
  }
  if (monthKey(state.currentDate) === month) add(state.expenses);
  // Whole cents, so sums like 0.1 + 0.2 never reach the screen
  for (const c of SPEND_CATEGORY_IDS) byCategory[c] = Math.round(byCategory[c] * 100) / 100;
  const total = Math.round(SPEND_CATEGORY_IDS.reduce((s, c) => s + byCategory[c], 0) * 100) / 100;
  return { total, byCategory };
}

/** `month` and `day` in `year`; 29 Feb becomes 1 Mar in a common year. */
const inYear = (year: number, date: string) => {
  const [, m, d] = date.split("-").map(Number);
  return addDays(`${year}-${String(m).padStart(2, "0")}-01`, d - 1);
};

/** The next `monthDay` ("MM-DD") from `today` on. */
export function nextBirthday(monthDay: string, today: string) {
  const year = Number(today.slice(0, 4));
  const date = inYear(year, `${year}-${monthDay}`);
  return date < today ? inYear(year + 1, `${year}-${monthDay}`) : date;
}

/** " · turns 34", or nothing when the year is not known. */
export const turnsLabel = ({ turns, ageUnknown }: Pick<BirthdayItem, "turns" | "ageUnknown">) =>
  ageUnknown ? "" : ` · turns ${turns}`;
export const birthdayLabel = (date: string, b: Pick<BirthdayItem, "turns" | "ageUnknown">) =>
  formatDayMonth(date) + turnsLabel(b);

/** This person's birthday in `year`, when the next one is on `next`. */
export const birthdayIn = (b: Pick<BirthdayItem, "leapDay">, year: number, next: string) =>
  inYear(year, b.leapDay ? "2028-02-29" : next);

/** Works in both directions: a clock that is put back undoes the year it added. */
export function rollBirthday(b: BirthdayItem, from: string, to: string): BirthdayItem {
  const old = addDays(from, b.daysLeft);
  let date = old;
  let turns = b.turns;
  while (date < to) {
    date = birthdayIn(b, Number(date.slice(0, 4)) + 1, date);
    turns += 1;
  }
  for (;;) {
    const earlier = birthdayIn(b, Number(date.slice(0, 4)) - 1, date);
    if (earlier < to) break;
    date = earlier;
    turns -= 1;
  }
  if (turns === b.turns) return { ...b, daysLeft: diffDays(to, date) };
  const year = Number(date.slice(0, 4));
  return {
    ...b,
    turns,
    daysLeft: diffDays(to, date),
    dateLabel: birthdayLabel(date, { ...b, turns }),
    gifts: b.gifts.map((g) => {
      const doneFor = g.done ? Number(old.slice(0, 4)) : g.doneFor;
      return { ...g, done: doneFor === year, ...(doneFor ? { doneFor } : {}) };
    }),
  };
}

/** Open tasks for `today`, and those dated after it, soonest first. */
export function splitByDate(tasks: TaskItem[], today: string) {
  const isLater = (t: TaskItem) => t.date !== undefined && t.date > today;
  return {
    due: tasks.filter((t) => !isLater(t)),
    later: tasks.filter(isLater).sort((a, b) => a.date!.localeCompare(b.date!)),
  };
}

/**
 * Ticks a task, or takes the tick back. A scheduled task ticked early is finished
 * today; it keeps its date, so that unticking it can put it back on its day.
 */
export function tickTask(state: PlannerState, id: string): PlannerState {
  const { tasks, laterTasks, currentDate } = state;
  const early = laterTasks.find((t) => t.id === id);
  if (early) {
    const rest = laterTasks.filter((t) => t !== early);
    return gainXp({ ...state, tasks: [...tasks, { ...early, done: true }], laterTasks: rest }, 10);
  }
  const task = tasks.find((t) => t.id === id);
  if (!task) return state;
  const next = gainXp(state, task.done ? -10 : 10);
  if (task.done && task.date !== undefined && task.date > currentDate) {
    return {
      ...next,
      tasks: tasks.filter((t) => t !== task),
      laterTasks: splitByDate([...laterTasks, { ...task, done: false }], currentDate).later,
    };
  }
  return { ...next, tasks: tasks.map((t) => (t === task ? { ...t, done: !t.done } : t)) };
}

/** Marks a bill paid for the month that is owed first, or takes that back. */
export function tickBill(state: PlannerState, id: string): PlannerState {
  const bill = state.bills.find((b) => b.id === id);
  if (!bill) return state;
  const ticked = togglePaid(bill, state.currentDate);
  return gainXp({ ...state, bills: state.bills.map((b) => (b === bill ? ticked : b)) }, bill.paid ? -10 : 10);
}

export function tickMilestone(state: PlannerState, goalId: string, id: string): PlannerState {
  const goal = state.goals.find((g) => g.id === goalId);
  const milestone = goal?.milestones.find((m) => m.id === id);
  if (!goal || !milestone) return state;
  const done = !milestone.done;
  const milestones = goal.milestones.map((m) => (m === milestone ? { ...m, done } : m));
  return gainXp(
    { ...state, goals: state.goals.map((g) => (g === goal ? { ...g, milestones } : g)) },
    done ? 15 : -15,
  );
}

/** Ticks set `i` of an exercise, or takes the tick back. */
export function tickSet(state: PlannerState, exerciseId: string, i: number): PlannerState {
  const exercise = state.exercises.find((e) => e.id === exerciseId);
  if (!exercise) return state;
  const sets = [...exercise.sets];
  sets[i] = !sets[i];
  return gainXp(
    { ...state, exercises: state.exercises.map((e) => (e === exercise ? { ...e, sets } : e)) },
    sets[i] ? 5 : -5,
  );
}

/** Sets what is kept beside a goal. Nothing is kept under an id that is no goal's: an empty one stops the sync. */
export function setGoalExtras(state: PlannerState, goalId: string, extras: PlannerState["goalExtras"][string]): PlannerState {
  if (!state.goals.some((g) => g.id === goalId)) return state;
  return { ...state, goalExtras: { ...state.goalExtras, [goalId]: extras } };
}

/** Adds glasses of water, or takes them back. The same object when the count cannot change. */
export function addGlasses(state: PlannerState, delta: number, at: string): PlannerState {
  const waterGlasses = Math.max(0, Math.min(12, state.waterGlasses + delta));
  if (waterGlasses === state.waterGlasses) return state;
  return gainXp(
    { ...state, waterGlasses, waterLastTime: delta > 0 ? at : waterGlasses ? state.waterLastTime : "" },
    4 * (waterGlasses - state.waterGlasses),
  );
}

/**
 * Moves the "today" fields to `newKey`, archiving the old day first.
 * Returns the same object when there is nothing to do.
 */
export function rollTo(state: PlannerState, newKey: string): PlannerState {
  const oldKey = state.currentDate;
  if (newKey === oldKey) return state;
  const gap = diffDays(oldKey, newKey);
  // One day back is usually travel across timezones: keep the current day
  if (gap === -1) return state;

  const days = { ...state.days, [oldKey]: buildDayRecord(state) };
  const open = days[newKey] ?? blankRecord(newKey);
  delete days[newKey];

  const week = weekKeys(newKey);
  const at = (key: string) => (key === newKey ? open : key < newKey ? days[key] : undefined);
  const { due: carried, later: laterTasks } = splitByDate(
    [...state.tasks.filter((t) => !t.done), ...state.laterTasks],
    newKey
  );
  const carriedIds = new Set(carried.map((t) => t.id));

  const habits: HabitItem[] = state.habits.map((h) => {
    const run = habitRun(h, oldKey);
    return {
      ...h,
      days: week.map((k) => at(k)?.habitsDone.includes(h.id) ?? false),
      doneToday: open.habitsDone.includes(h.id),
      streak: runLength(run, newKey),
      ...(run ? { run } : {}),
    };
  });

  const gratitude = gratitudeRun(state);
  const next: PlannerState = {
    ...state,
    currentDate: newKey,
    days,
    tasks: [...carried, ...open.tasks.filter((t) => !carriedIds.has(t.id))],
    laterTasks,
    blocks: open.blocks,
    notes: open.notes,
    expenses: open.expenses,
    habits,
    gardenFlowers: week.map((k) => at(k)?.flowers ?? 0),
    focusSessionsDone: open.focusSessions,
    focusMinutesToday: open.focusMinutes,
    todayMood: open.mood,
    waterGlasses: open.waterGlasses,
    waterLastTime: open.waterLastTime ?? "",
    steps: open.steps,
    sleepBedMin: open.sleepBedMin ?? state.sleepBedMin,
    sleepWakeMin: open.sleepWakeMin ?? state.sleepWakeMin,
    plate: { ...open.plate },
    exercises: state.exercises.map((e) => ({
      ...e,
      sets: e.sets.map((_, i) => open.exerciseSets[e.id]?.[i] ?? false),
    })),
    gratitude: open.gratitude,
    gratitudeStreak: runLength(gratitude, newKey),
    ...(gratitude ? { gratitudeRun: gratitude } : {}),
    // Countdowns move both ways, so a wrong clock that is corrected changes no real date
    contacts: state.contacts.map((c) => ({ ...c, daysSince: c.daysSince + gap })),
    plants: state.plants.map((p) => ({ ...p, daysUntilWater: p.daysUntilWater - gap })),
    trips: state.trips.map((t) => ({ ...t, daysAway: t.daysAway - gap })),
    birthdays: state.birthdays.map((b) => rollBirthday(b, oldKey, newKey)),
  };
  if (open.sleepBedMin !== null) next.sleepSetOn = newKey;

  if (monthKey(oldKey) !== monthKey(newKey)) {
    next.bills = state.bills.map((b) => billOn(b, oldKey, newKey));
  }
  return next;
}

/** Ticks a habit on weekday `dayIdx` (0 = Mon) of the current week. Future days are ignored. */
export function toggleHabit(state: PlannerState, habitId: string, dayIdx: number): PlannerState {
  const today = state.currentDate;
  const todayIdx = weekdayIndex(today);
  const habit = state.habits.find((h) => h.id === habitId);
  if (!habit || dayIdx < 0 || dayIdx > todayIdx) return state;
  const on = !habit.days[dayIdx];
  const week = weekKeys(today);
  const date = week[dayIdx];
  const habits = state.habits.map((h) => {
    if (h.id !== habitId) return h;
    const days = [...h.days];
    days[dayIdx] = on;
    // The demo's runs, and those from v2, go back further than the records: an old one is kept, not counted again
    let old = h.oldRun ?? habitRun(h, today) ?? { n: 0, on: date };
    if (!on && covers(old, date)) old = { n: diffDays(firstDay(old), date), on: addDays(date, -1) };
    const ticked = (key: string) =>
      covers(old, key) || (key >= week[0] ? days[weekdayIndex(key)] : state.days[key]?.habitsDone.includes(h.id));
    const run = { n: 0, on: days[todayIdx] ? today : addDays(today, -1) };
    if (dayIdx === todayIdx) run.n = Math.max(0, h.streak + (on ? 1 : -1));
    else while (ticked(addDays(run.on, -run.n))) run.n += 1;
    const joined = !old.n || (covers(run, firstDay(old)) && covers(run, old.on));
    return {
      ...h,
      days,
      doneToday: dayIdx === todayIdx ? on : h.doneToday,
      isNew: h.isNew && !run.n, // until its first streak
      streak: run.n,
      run,
      oldRun: joined ? undefined : old,
    };
  });
  // Only today's tick is worth XP, by the card or by its letter
  if (dayIdx === todayIdx) return gainXp({ ...state, habits }, on ? 8 : -8);
  // A past day's tick also goes into that day's record, or the next rollover would lose it
  const record = state.days[date] ?? blankRecord(date);
  const others = record.habitsDone.filter((id) => id !== habitId);
  return {
    ...state,
    habits,
    days: { ...state.days, [date]: { ...record, habitsDone: on ? [...others, habitId] : others } },
  };
}

/** Adds XP, or takes back what an undone tick gave; never below the start of level 1. */
export function gainXp(state: PlannerState, amount: number): PlannerState {
  const total = Math.max(100, state.level * 100 + state.xp + amount);
  return { ...state, xp: total % 100, level: Math.floor(total / 100) };
}

/** Credits `minutes` of focus to the current day. */
export function creditFocus(state: PlannerState, minutes: number): PlannerState {
  const i = weekdayIndex(state.currentDate);
  return gainXp(
    {
      ...state,
      focusSessionsDone: Math.min(state.focusSessionsTotal, state.focusSessionsDone + 1),
      focusMinutesToday: state.focusMinutesToday + minutes,
      gardenFlowers: state.gardenFlowers.map((c, idx) => (idx === i ? c + 1 : c)),
    },
    18,
  );
}

/** Works out anew which bills are paid: an older version may have saved the flag by another rule. */
function checkBills(state: PlannerState): PlannerState {
  const bills = state.bills.map((b) => billOn(b, state.currentDate));
  return bills.some((b, i) => b.paid !== state.bills[i].paid) ? { ...state, bills } : state;
}

/**
 * Brings the state up to the moment `now`: a finished focus timer is credited
 * (once, to the day it ended on) and the day is rolled over.
 */
export function settle(state: PlannerState, now: Date, toKeyOf: (d: Date) => string): PlannerState {
  let next = state;
  const { endsAt, mode } = state.focusTimer;
  if (endsAt !== null && endsAt <= now.getTime()) {
    const endKey = toKeyOf(new Date(endsAt));
    if (endKey > next.currentDate) next = rollTo(next, endKey);
    next = creditFocus(next, mode);
    next = creditTaskFocus(next, endKey, state.focusTimer.taskId, mode);
    next = { ...next, focusTimer: { ...next.focusTimer, endsAt: null, secondsLeft: mode * 60 } };
  }
  const today = toKeyOf(now);
  // A clock that is years off is put right later: until then the current day stays
  if (isReal(today) || !isReal(next.currentDate)) next = rollTo(next, today);
  return checkBills(isReal(next.currentDate) ? moveUnreal(next) : next);
}

/** The days firestore.rules takes. Any other comes from a wrong clock. */
const FIRST_DAY = "2020-01-01";
const LAST_DAY = "2099-12-31";
const isReal = (key: string) => key >= FIRST_DAY && key <= LAST_DAY;

/** Days made under a wrong clock, moved to the nearest free ones the server takes, or they could never be saved online. */
function moveUnreal(state: PlannerState): PlannerState {
  const wrong = Object.keys(state.days).filter((key) => !isReal(key)).sort();
  if (!wrong.length) return state;
  const days = { ...state.days };
  for (const key of wrong) {
    const early = key < FIRST_DAY;
    let to = early ? FIRST_DAY : LAST_DAY;
    while (days[to] || to === state.currentDate) to = addDays(to, early ? 1 : -1);
    days[to] = { ...days[key], date: to };
    delete days[key];
  }
  return { ...state, days };
}

/**
 * The day the demo was made, or null for a planner that did not begin as it. Only
 * the demo has spending known by the month, and its history starts six days before.
 */
export function demoDay(state: Pick<PlannerState, "days" | "monthBaseline">): string | null {
  const first = Object.keys(state.days).sort()[0];
  return first && Object.keys(state.monthBaseline).length ? addDays(first, 6) : null;
}
