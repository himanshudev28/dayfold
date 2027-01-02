/** Which pop-up is worth showing right now. Pure, and only ever built from the planner's own data. */
import { dueIn, paidUpTo, tapMonth } from "./bills";
import { addDays, monthKey, weekdayIndex } from "./dates";
import { pageShown } from "./look";
import { formatMoney } from "./money";
import { dayBlocks } from "./plan/link";
import { prefsOf } from "./planner-docs";
import type { PlannerState, ViewId } from "./types";

export type NudgeKind = "water" | "plant" | "block" | "bill" | "habit" | "focus" | "birthday" | "task";

export interface Nudge {
  /** Stable for the same subject, so it is not shown twice in a row. */
  id: string;
  kind: NudgeKind;
  title: string;
  body: string;
}

/** The page each kind belongs to: a hidden page raises nothing. The rest are Today's, which is always shown. */
const PAGE_OF: Partial<Record<NudgeKind, ViewId>> = { water: "health", plant: "family", bill: "money", birthday: "family" };
export const nudgePageShown = (state: Pick<PlannerState, "prefs">, kind: NudgeKind) => {
  const page = PAGE_OF[kind];
  return !page || pageShown(state, page);
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const span = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
};
const clock = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const inDays = (days: number) => (days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`);

/** Everything true and useful now, most pressing first. */
export function nudgeCandidates(
  state: PlannerState,
  todayKey: string,
  nowMin: number,
  /** A block whose own card is up: a pop-up would say it twice. */
  cardedId: string | null = null,
): Nudge[] {
  // Nothing interrupts a running focus session
  if (state.focusTimer.endsAt !== null) return [];
  const out: Nudge[] = [];
  const awake = nowMin >= 8 * 60 && nowMin < 22 * 60;
  if (!awake) return out;

  const { lead } = prefsOf(state);
  const block = dayBlocks(state)
    .filter((b) => b.id !== cardedId && !b.done && b.startMin > nowMin && b.startMin - nowMin <= lead)
    .sort((a, b) => a.startMin - b.startMin)[0];
  if (block) {
    out.push({
      id: `block:${block.id}`,
      kind: "block",
      title: `${block.title} in ${span(block.startMin - nowMin)}`,
      body: `Starts at ${clock(block.startMin)}${block.subtitle ? ` · ${block.subtitle}` : ""}`,
    });
  }

  if (state.waterGlasses < state.waterGoal) {
    const count = `${state.waterGlasses}/${state.waterGoal} today`;
    const [h, m] = state.waterLastTime.split(":").map(Number);
    const since = state.waterLastTime ? nowMin - (h * 60 + m) : null;
    if (since !== null && since >= 90) {
      out.push({ id: "water", kind: "water", title: "Time for a glass", body: `Last one was ${span(since)} ago · ${count}` });
    } else if (state.waterGlasses === 0 && nowMin >= 10 * 60) {
      out.push({ id: "water", kind: "water", title: "Time for a glass", body: "No water logged yet today" });
    }
  }

  const thirsty = state.plants.filter((p) => p.daysUntilWater <= 0).sort((a, b) => a.daysUntilWater - b.daysUntilWater);
  if (thirsty.length) {
    const late = -thirsty[0].daysUntilWater;
    const more = thirsty.length > 1 ? ` · ${thirsty.length - 1} more waiting` : "";
    out.push({
      id: `plant:${thirsty[0].id}`,
      kind: "plant",
      title: `${thirsty[0].name} is thirsty`,
      body: `${late === 0 ? "Water due today" : `${plural(late, "day")} overdue`}${more}`,
    });
  }

  for (let days = 0; days <= 3; days++) {
    const key = addDays(todayKey, days);
    const month = monthKey(key);
    const bill = state.bills.find((b) => dueIn(b, month) === key && month > paidUpTo(b, todayKey));
    if (bill) {
      out.push({
        id: `bill:${bill.id}`,
        kind: "bill",
        title: `${bill.name} due ${inDays(days)}`,
        // Money marks the payment owed first, which can still be the month before's
        body: `${formatMoney(bill.amount)}${tapMonth(bill, todayKey) === month ? " · mark it paid in Money" : ""}`,
      });
      break;
    }
  }

  const person = state.birthdays
    .filter((b) => b.daysLeft >= 0 && b.daysLeft <= 7)
    .sort((a, b) => a.daysLeft - b.daysLeft)[0];
  if (person) {
    const done = person.gifts.filter((g) => g.done).length;
    out.push({
      id: `birthday:${person.id}`,
      kind: "birthday",
      title: `${person.name}'s birthday ${inDays(person.daysLeft)}`,
      body: person.gifts.length ? `${done} of ${person.gifts.length} gift ideas done` : person.ageUnknown ? "Something nice to plan?" : `Turns ${person.turns}`,
    });
  }

  const open = state.tasks.filter((t) => !t.done);
  if (nowMin >= 10 * 60 && open.length) {
    out.push({
      id: "task",
      kind: "task",
      title: `${plural(open.length, "to-do")} left today`,
      body: open.map((t) => t.title).join(", "),
    });
  }

  const today = weekdayIndex(todayKey);
  const unfinished = state.habits.filter((h) => !h.days[today] && !h.doneToday);
  if (nowMin >= 18 * 60 && unfinished.length) {
    out.push({
      id: "habit",
      kind: "habit",
      title: `${plural(unfinished.length, "habit")} left today`,
      body: unfinished.map((h) => h.name).join(", "),
    });
  }

  if (nowMin >= 11 * 60 && nowMin < 20 * 60 && state.focusSessionsDone < state.focusSessionsTotal) {
    out.push({
      id: "focus",
      kind: "focus",
      title: state.focusMinutesToday ? `${span(state.focusMinutesToday)} of focus today` : "No focus session yet",
      body: state.focusMinutesToday
        ? `${state.focusSessionsDone} of ${state.focusSessionsTotal} sessions done`
        : "A 25 minute sprint is ready on Today",
    });
  }

  return out.filter((n) => nudgePageShown(state, n.kind));
}

/** The next allowed one after `lastId`, taking turns; never `lastId` again straight away. */
export function pickNudge(
  state: PlannerState,
  todayKey: string,
  nowMin: number,
  lastId: string | null,
  allowed: (kind: NudgeKind) => boolean = () => true,
  cardedId: string | null = null,
): Nudge | null {
  const all = nudgeCandidates(state, todayKey, nowMin, cardedId);
  // Find the last one before filtering: its place in the turn still counts once its kind is off
  const from = all.findIndex((n) => n.id === lastId) + 1;
  const inTurn = [...all.slice(from), ...all.slice(0, from)];
  return inTurn.find((n) => n.id !== lastId && allowed(n.kind)) ?? null;
}

export const FIRST_AFTER_MS = 20_000;
export const GAP_MS = 3 * 60_000;
const REPEAT_MS = 60 * 60_000;

/** The one not to repeat. After an hour with nothing else to say, it may come again. */
export const notAgain = (now: number, lastShownAt: number | null, lastId: string | null) =>
  lastShownAt !== null && now - lastShownAt >= REPEAT_MS ? null : lastId;

/** Whether enough time has passed. `lastShownAt` is null until the first one. */
export function nudgeDue(now: number, startedAt: number, lastShownAt: number | null): boolean {
  return lastShownAt === null ? now - startedAt >= FIRST_AFTER_MS : now - lastShownAt >= GAP_MS;
}
