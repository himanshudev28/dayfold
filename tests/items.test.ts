/* Adding and changing one's own bills, jars, birthdays and blocks, and changing tasks and events. */
import { describe, expect, it } from "vitest";
import { buildItems } from "../src/components/views/CalendarView";
import { billDue, paidUpTo, togglePaid } from "../src/lib/bills";
import { fromDocs, toDocs } from "../src/lib/cloud/shape";
import { rollTo } from "../src/lib/day";
import {
  callEvery, eventLength, freeStart, jarSteps, readTags, saveItem, type ItemEdit, type ItemValues,
} from "../src/lib/items";
import { saveUserCopy, readUserCopy } from "../src/lib/cloud/sync";
import { keepBudget, monthBudget, parseAmount, resetBudget } from "../src/lib/money";
import { validateState } from "../src/lib/persist";
import { nudgeCandidates } from "../src/lib/nudges";
import { removeOwn, restoreItem } from "../src/lib/remove";
import { eventMinutes, todaysEvents } from "../src/lib/schedule";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import type { CalendarEvent, PlannerState, TaskItem } from "../src/lib/types";

const DAY = "2027-03-10";
let n = 0;
const newId = () => `new${++n}`;
const save = (s: PlannerState, edit: ItemEdit) => saveItem(s, edit, newId)!;
const empty = () => createEmptyState(DAY);
const bill = (over: Partial<ItemValues["bill"]> = {}) => ({ name: "Rent", amount: 12000, dueDay: 28, sub: false, ...over });

describe("bills", () => {
  it("a new one whose day has passed is due next month, not overdue", () => {
    const [b] = save(empty(), { kind: "bill", values: bill({ dueDay: 5 }) }).bills;
    expect(billDue(b, DAY)).toMatchObject({ date: "2027-04-05", days: 26 });
    expect(b.initial).toBe("R");
  });
  it("one due on the 31st falls on the last day of a short month", () => {
    const [b] = save(createEmptyState("2027-02-10"), { kind: "bill", values: bill({ dueDay: 31 }) }).bills;
    expect(billDue(b, "2027-02-10").date).toBe("2027-02-28");
  });

  const start = () => save(empty(), { kind: "bill", values: bill() });
  const edit = (s: PlannerState, dueDay: number) => save(s, { kind: "bill", id: s.bills[0].id, values: bill({ dueDay }) });

  it("another due day keeps this month owed, unless the bill was only added after that day", () => {
    expect(billDue(edit(start(), 5).bills[0], DAY).date).toBe("2027-04-05"); // added today
    const older = rollTo(start(), "2027-04-27");
    const paid = { ...older, bills: [togglePaid(older.bills[0], older.currentDate)] }; // March, late
    expect(billDue(paid.bills[0], "2027-04-27").date).toBe("2027-04-28");
    expect(billDue(edit(paid, 5).bills[0], "2027-04-27").date).toBe("2027-04-05");
  });
  it("a paid bill stays paid for the same month, whatever its new day", () => {
    let s = start();
    s = { ...s, bills: [togglePaid(s.bills[0], DAY)] };
    expect(paidUpTo(s.bills[0], DAY)).toBe("2027-03");
    for (let day = 1; day <= 31; day++) {
      const b = edit(s, day).bills[0];
      expect([day, b.paid, paidUpTo(b, DAY), billDue(b, DAY).date.slice(0, 7)]).toEqual([day, true, "2027-03", "2027-04"]);
    }
  });
  it("an overdue bill stays owed when its day is corrected", () => {
    const s = rollTo(start(), "2027-04-02"); // March was never paid
    expect(billDue(s.bills[0], s.currentDate).days).toBe(-5);
    expect(billDue(edit(s, 25).bills[0], s.currentDate).date).toBe("2027-03-25");
  });
  it("changing a demo bill changes its calendar entries, and keeps its colour", () => {
    const s = createInitialState("2026-12-26");
    const next = save(s, { kind: "bill", id: "bl2", values: bill({ name: "Flat rent", dueDay: 1, sub: false }) });
    expect(next.calendarEvents.some((e) => e.billId === "bl2")).toBe(false);
    const items = buildItems(next, "2026-12-26", ["2026-12", "2027-01"]);
    const rent = (date: string) => items.get(date)!.filter((i) => /rent/i.test(i.title)).map((i) => i.title);
    expect(rent("2026-12-01")).toEqual(["Rent · ₹18,000"]); // the past stays as it was
    expect(rent("2027-01-01")).toEqual(["Flat rent · ₹12,000"]);
    expect(next.bills.find((b) => b.id === "bl2")).toMatchObject({ name: "Flat rent", tone: "ink", edited: true });
  });
});

describe("the Calendar", () => {
  const titles = (s: PlannerState, date: string) =>
    (buildItems(s, s.currentDate, [date.slice(0, 7)]).get(date) ?? []).map((i) => i.title);
  it("shows a bill or a birthday whose name starts like another one", () => {
    let s = createInitialState("2026-12-26");
    s = save(s, { kind: "bill", values: bill({ name: "Re", amount: 5, dueDay: 5 }) });
    s = save(s, { kind: "bill", values: bill({ name: "Gym", amount: 7, dueDay: 20 }) });
    s = save(s, { kind: "birthday", values: { name: "A", month: 12, day: 29, born: null, gifts: [] } });
    expect(titles(s, "2027-01-05")).toContain("Re · ₹5");
    expect(titles(s, "2027-01-20")).toContain("Gym · ₹7");
    expect(titles(s, "2026-12-29")).toContain("A's birthday");
  });
  it("does not ask for a bill from before it was added", () => {
    const s = save(empty(), { kind: "bill", values: bill({ dueDay: 5 }) });
    expect(titles(s, "2027-03-05")).toEqual([]);
    expect(titles(s, "2027-04-05")).toEqual(["Rent · ₹12,000"]);
  });
  it("a birthday on 29 February is on 1 March only in common years", () => {
    const s = save(empty(), { kind: "birthday", values: { name: "Leap", month: 2, day: 29, born: 2000, gifts: [] } });
    for (const x of [s, fromDocs(toDocs(s), empty())]) {
      expect(titles(x, "2028-02-29")).toEqual(["Leap's birthday · 28"]);
      expect(titles(x, "2029-03-01")).toEqual(["Leap's birthday · 29"]);
      const rolled = rollTo(rollTo(x, "2028-03-05"), "2032-02-01");
      expect(rolled.birthdays[0]).toMatchObject({ daysLeft: 28, turns: 32, dateLabel: "29 Feb · turns 32" });
    }
    const moved = save(s, { kind: "birthday", id: s.birthdays[0].id, values: { name: "Leap", month: 3, day: 1, born: 2000, gifts: [] } });
    expect("leapDay" in moved.birthdays[0]).toBe(false);
  });
});

describe("jars", () => {
  it("is never fuller than its goal, and keeps its place when changed", () => {
    let s = save(empty(), { kind: "jar", values: { name: "Bike", target: 5000, saved: 1000, monthly: 0 } });
    s = save(s, { kind: "jar", values: { name: "Trip", target: 900, saved: 0, monthly: 100 } });
    s = save(s, { kind: "jar", id: s.savingsJars[0].id, values: { name: "Cycle", target: 800, saved: 1000, monthly: 0 } });
    expect(s.savingsJars.map((j) => [j.name, j.saved, j.target])).toEqual([["Cycle", 800, 800], ["Trip", 0, 900]]);
  });
});

describe("birthdays", () => {
  const person = (over: Partial<ItemValues["birthday"]> = {}) => ({ name: "Asha", month: 3, day: 12, born: 1990, gifts: ["Book"], ...over });
  it("counts to the next one, today included", () => {
    const at = (month: number, day: number) => save(empty(), { kind: "birthday", values: person({ month, day }) }).birthdays[0];
    expect(at(3, 12)).toMatchObject({ daysLeft: 2, turns: 37, dateLabel: "12 Mar · turns 37" });
    expect(at(3, 10)).toMatchObject({ daysLeft: 0, turns: 37 });
    expect(at(3, 9)).toMatchObject({ daysLeft: 365, turns: 38 });
  });
  it("without a year no age is shown anywhere, also a year later and after a sync", () => {
    const s = save(empty(), { kind: "birthday", values: person({ born: null, gifts: [] }) });
    for (const x of [s, rollTo(s, "2028-03-11"), fromDocs(toDocs(s), s)]) {
      expect(x.birthdays[0].ageUnknown).toBe(true);
      expect(x.birthdays[0].dateLabel).toBe("12 Mar");
      expect(JSON.stringify(nudgeCandidates(x, x.currentDate, 720))).not.toMatch(/turns/i);
    }
    const known = save(s, { kind: "birthday", id: s.birthdays[0].id, values: person() });
    expect(known.birthdays[0]).toMatchObject({ turns: 37, dateLabel: "12 Mar · turns 37" });
    expect("ageUnknown" in known.birthdays[0]).toBe(false);
  });
  it("gift ideas that stay keep their tick", () => {
    let s = save(empty(), { kind: "birthday", values: person({ gifts: ["Book", "Cake"] }) });
    s = { ...s, birthdays: s.birthdays.map((b) => ({ ...b, gifts: b.gifts.map((g) => ({ ...g, done: g.text === "Cake" })) })) };
    s = save(s, { kind: "birthday", id: s.birthdays[0].id, values: person({ gifts: ["Cake", "Card"] }) });
    expect(s.birthdays[0].gifts.map((g) => [g.text, g.done])).toEqual([["Cake", true], ["Card", false]]);
  });
});

describe("blocks", () => {
  const block = { title: "Gym", startMin: 22 * 60, durationMin: 180, place: "", category: "Health" as const };
  it("ends with the day", () => {
    expect(save(empty(), { kind: "block", values: block }).blocks[0]).toMatchObject({ durationMin: 120, tone: "green" });
  });
  it("starts in the first free hour", () => {
    const plan = save(empty(), { kind: "block", values: { ...block, startMin: 600, durationMin: 60 } }).blocks;
    expect(freeStart(plan, 0)).toBe(360);
    expect(freeStart(plan, 9 * 60 + 40)).toBe(660);
    expect(freeStart(plan, 23 * 60)).toBe(21 * 60);
  });
});

describe("tasks", () => {
  const task = (id: string, over: Partial<TaskItem> = {}): TaskItem => ({ id, title: id, category: "Work", duration: "15m", done: false, starred: true, ...over });
  const values = (over: Partial<ItemValues["task"]> = {}) => ({ title: "New name", category: "Home", duration: "1h", date: DAY, note: "", ...over });
  const s = { ...empty(), tasks: [task("a", { note: "old", subtasks: [{ id: "x", text: "x", done: true }] }), task("late", { date: "2027-03-01" }), task("done", { done: true })], laterTasks: [task("z", { date: "2027-03-20" })] };

  it("changes in place and keeps the rest", () => {
    const next = save(s, { kind: "task", id: "a", values: values() });
    expect(next.tasks.map((t) => t.id)).toEqual(["a", "late", "done"]);
    expect(next.tasks[0]).toEqual({ id: "a", title: "New name", category: "Home", duration: "1h", done: false, starred: true, subtasks: [{ id: "x", text: "x", done: true }] });
    expect(save(s, { kind: "task", id: "late", values: values() }).tasks[1].date).toBe("2027-03-01");
  });
  it("moves between today and a later day, once in all", () => {
    const later = save(s, { kind: "task", id: "a", values: values({ date: "2027-03-15" }) });
    expect([later.tasks.map((t) => t.id), later.laterTasks.map((t) => t.id)]).toEqual([["late", "done"], ["a", "z"]]);
    const back = save(later, { kind: "task", id: "z", values: values() });
    expect([back.tasks.map((t) => t.id), back.laterTasks.map((t) => t.id)]).toEqual([["late", "done", "z"], ["a"]]);
  });
  it("a finished one stays today", () => {
    expect(save(s, { kind: "task", id: "done", values: values({ date: "2027-03-15" }) }).tasks).toHaveLength(3);
  });
});

describe("events", () => {
  const event = (over: Partial<CalendarEvent>): CalendarEvent => ({ id: "e", date: DAY, title: "Work", category: "Work", tone: "blue", kind: "event", ...over });
  it("an end that was kept in the title becomes its length", () => {
    expect(eventLength(event({ title: "Work (until 17:00)", time: "09:00" }))).toEqual({ title: "Work", durationMin: 480 });
    expect(eventLength(event({ title: "Night (until 06:00)", time: "22:00" }))).toEqual({ title: "Night", durationMin: 480 });
    expect(eventLength(event({ title: "Shop (until 17:00)" }))).toEqual({ title: "Shop (until 17:00)", durationMin: 60 });
  });
  it("counts for its real length, up to midnight", () => {
    const long = event({ time: "22:00", durationMin: 480 });
    expect(todaysEvents([long], DAY)[0].durationMin).toBe(120);
    expect(eventMinutes({}, 600)).toBe(60);
  });
  it("without a time it has no length", () => {
    const s = { ...empty(), calendarEvents: [event({ time: "09:00", durationMin: 90, weekly: true })] };
    const next = save(s, { kind: "event", id: "e", values: { title: "Off", date: "2027-04-01", time: "", durationMin: 90, category: "Me" } });
    expect(next.calendarEvents).toEqual([{ id: "e", date: "2027-04-01", title: "Off", category: "Me", tone: "violet", kind: "event", weekly: true }]);
  });
});

describe("delete, Undo and other devices", () => {
  it("a bill, a jar and a birthday come back as they were, with their calendar entries", () => {
    const s = createInitialState("2026-12-26");
    for (const [kind, id] of [["bill", "bl1"], ["bill", "bl2"], ["jar", "j2"], ["birthday", "bd1"]] as const) {
      const gone = removeOwn(s, kind, id)!;
      expect(JSON.stringify([gone.state.bills, gone.state.savingsJars, gone.state.birthdays])).not.toContain(`"${id}"`);
      expect(gone.state.calendarEvents.some((e) => e.billId === id)).toBe(false);
      const back = restoreItem(gone.state, gone.removed);
      const sorted = (x: PlannerState) => ({ ...x, calendarEvents: [...x.calendarEvents].sort((a, b) => a.id.localeCompare(b.id)) });
      expect(sorted(back)).toEqual(sorted(s));
    }
  });
  it("saving a form for something deleted meanwhile changes nothing", () => {
    expect(saveItem(empty(), { kind: "bill", id: "gone", values: bill() }, newId)).toBeNull();
  });
  it("everything new survives being saved online and read back", () => {
    let s = save(empty(), { kind: "bill", values: bill({ sub: true }) });
    s = save(s, { kind: "jar", values: { name: "Bike", target: 5000, saved: 10, monthly: 0 } });
    s = save(s, { kind: "birthday", values: { name: "Asha", month: 2, day: 28, born: 1990, gifts: ["Book"] } });
    s = save(s, { kind: "block", values: { title: "Gym", startMin: 600, durationMin: 45, place: "Club", category: "Health" } });
    s = { ...s, calendarEvents: [{ id: "e", date: DAY, title: "Work", category: "Work", tone: "blue", kind: "event", time: "09:00", durationMin: 480 }] };
    const back = fromDocs(toDocs(s), empty());
    expect(back.savingsJars).toEqual(s.savingsJars);
    expect(back.birthdays).toEqual(s.birthdays);
    expect(back.blocks).toEqual(s.blocks);
    expect(back.calendarEvents).toEqual(s.calendarEvents);
    expect(back.bills[0]).toMatchObject({ name: "Rent", isSub: true, dueDay: 28, paid: false });
  });
});

it("amounts are read the way people here write them", () => {
  expect(["499", "₹1,20,000", "Rs. 250", "4.5", "abc", "-5"].map(parseAmount)).toEqual([499, 120000, 250, 4.5, 0, 0]);
});

describe("budget, family, contacts, plants, goals and entries", () => {
  const start = () => createInitialState("2026-12-26");
  const synced = (s: PlannerState) => fromDocs(structuredClone(toDocs(s)), createEmptyState(s.currentDate));

  it("a budget is kept on this device and on the others, and is not there until it is set", () => {
    const none = createEmptyState("2026-12-26");
    expect(toDocs(none)).not.toHaveProperty("data/budget");
    expect("monthBudget" in synced(none)).toBe(false);
    const s = save(start(), { kind: "budget", values: { month: 60000, day: 900 } });
    for (const x of [s, synced(s)]) expect([monthBudget(x), x.dailyBudget]).toEqual([60000, 900]);
    expect(monthBudget(none)).toBe(2400);
    expect(monthBudget(start())).toBe(45000);
  });

  it("an older version that saves without the budget does not take it away", () => {
    const none = createEmptyState("2026-12-26");
    const here = save(start(), { kind: "budget", values: { month: 60000, day: 900 } });
    const { monthBudget: gone, ...older } = here;
    expect(gone).toBe(60000);
    // In another tab, and in the copy of a signed-in person that it saved last
    expect(keepBudget(older as PlannerState, here).monthBudget).toBe(60000);
    const kept: Record<string, string> = {};
    const store = { getItem: (k: string) => kept[k] ?? null, setItem: (k: string, v: string) => void (kept[k] = v) };
    saveUserCopy(store, "u", older as PlannerState, toDocs(here), null);
    expect(readUserCopy(store, "u", here.currentDate)?.monthBudget).toBe(60000);
    // Starting over does not take it away either: that would be refused, as an older version is
    expect(resetBudget(none, here).monthBudget).toBe(2400);
    expect(resetBudget(start(), here).monthBudget).toBe(45000);
    expect("monthBudget" in resetBudget(none, none)).toBe(false);
  });

  it("the owner may be called anything, also the name the demo once had", () => {
    const s = save(start(), { kind: "member", id: "maya", values: { name: "Himanshu", role: "" } });
    for (const x of [s, synced(s)]) expect(validateState(x as never, start()).state.family[0].name).toBe("Himanshu");
  });

  it("the quick buttons of a jar go with its goal; the demo's stay", () => {
    const steps = (target: number) =>
      jarSteps({ id: "x", name: "", subtitle: "", saved: 0, target, monthly: 0, tone: "sky", presets: [25, 100] });
    expect([100, 3000, 20000, 500000].map(steps)).toEqual([[5], [25, 100], [250, 1000], [5000, 25000]]);
    expect(start().savingsJars.map(jarSteps)).toEqual([[500, 2000], [500, 2000], [500, 2000]]);
  });

  it("a family member can be added, changed and removed, but not the first one", () => {
    let s = save(start(), { kind: "member", values: { name: "Asha", role: "Sister" } });
    const asha = s.family.at(-1)!;
    expect(asha).toMatchObject({ name: "Asha", role: "Sister", avatar: "", helpedCount: 0 });
    s = save(s, { kind: "member", id: asha.id, values: { name: "Asha", role: "" } });
    expect(synced(s).family.at(-1)).toEqual({ ...asha, role: "", edited: true });
    const removed = removeOwn(s, "member", asha.id)!;
    expect(removed.state.family).toHaveLength(4);
    expect(restoreItem(removed.state, removed.removed).family).toEqual(s.family);
    expect(removeOwn(s, "member", s.family[0].id)).toBeNull();
  });

  it("a contact and a plant are counted from the day given", () => {
    let s = save(start(), { kind: "contact", values: { name: "Nani", everyDays: 7, last: "2026-12-20" } });
    s = save(s, { kind: "plant", values: { name: "Tulsi", kind: "fern", everyDays: 2, last: "2026-12-25" } });
    for (const x of [s, synced(s)]) {
      expect(x.contacts.at(-1)).toMatchObject({ name: "Nani", daysSince: 6, everyDays: 7 });
      expect(x.plants.at(-1)).toMatchObject({ name: "Tulsi", daysUntilWater: 1, everyDays: 2, kind: "fern" });
    }
    expect(s.contacts.map(callEvery)).toEqual([4, 14, 30, 21, 7, 7]);
    const next = rollTo(s, "2026-12-28");
    for (const [kind, list] of [["contact", "contacts"], ["plant", "plants"]] as const) {
      const gone = removeOwn(s, kind, s[list].at(-1)!.id)!;
      expect(restoreItem(rollTo(gone.state, "2026-12-28"), gone.removed)[list]).toEqual(next[list]);
    }
  });

  it("a goal is changed with its steps kept, and Undo brings back all of it", () => {
    const s = start();
    const id = s.goals[0].id;
    const values = { title: "Swim a whole mile", tagline: "Slowly", tone: "green" as const };
    const next = save(s, { kind: "goal", id, values });
    expect(next.goals[0]).toEqual({ ...s.goals[0], ...values, shortTitle: "Swim a whole m" });
    expect(save(s, { kind: "goal", id, values: { ...values, title: s.goals[0].title } }).goals[0].shortTitle).toBe(s.goals[0].shortTitle);
    const extra = { ...next, goalExtras: { ...next.goalExtras, [id]: { notes: "mine" } } };
    const gone = removeOwn(extra, "goal", id)!;
    expect([gone.state.goals.some((g) => g.id === id), id in gone.state.goalExtras]).toEqual([false, false]);
    expect(restoreItem(gone.state, gone.removed)).toEqual(extra);
  });

  it("an entry keeps its day", () => {
    const s = start();
    const { id, date, dateKey } = s.journalEntries[1];
    const values = { title: "Better", body: "New text", mood: "Low" as const, tags: readTags("Work, #Home, work, ") };
    expect(save(s, { kind: "entry", id, values }).journalEntries[1]).toEqual({ id, date, dateKey, ...values, tags: ["work", "home"] });
  });
});
