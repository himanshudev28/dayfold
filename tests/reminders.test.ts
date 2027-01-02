import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { KINDS } from "../src/lib/notify";
import type { NudgeKind } from "../src/lib/nudges";
import { addDays, toKey } from "../src/lib/dates";
import { rollTo } from "../src/lib/day";
import { buildReminders, planReminders, refreshDevice, type DeviceDoc } from "../src/lib/push/reminders";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import type { CalendarEvent, PlannerState, ScheduleBlock } from "../src/lib/types";

const TODAY = "2026-12-28"; // a Monday
// The fixed times below are worked out when this file loads, so the zone is set first.
const zone = process.env.TZ;
process.env.TZ = "Asia/Kolkata";
const at = (day: string, time: string) => new Date(`${day}T${time}:00`).getTime();
const MORNING = at(TODAY, "07:00");

/** Nothing to say: the base for testing one kind at a time. */
const quiet = (patch: Partial<PlannerState> = {}, day = TODAY): PlannerState => ({
  ...createEmptyState(day),
  blocks: [], tasks: [], laterTasks: [], plants: [], bills: [], birthdays: [], habits: [], calendarEvents: [],
  waterGlasses: 8, waterGoal: 8, focusSessionsDone: 0, focusSessionsTotal: 0,
  ...patch,
});
const block = (startMin: number, patch: Partial<ScheduleBlock> = {}): ScheduleBlock => ({
  id: "b1", title: "Dentist", startMin, durationMin: 30, subtitle: "Room 2", tone: "blue", category: "Me", ...patch,
});
const event = (date: string, patch: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: "e1", date, title: "Lunch", category: "Me", tone: "blue", kind: "event", ...patch,
});
const bill = (dueDay: number, patch: object = {}) => ({
  id: "rent", name: "Rent", initial: "R", dueLabel: "", dueDay, amount: 120000, paid: false, tone: "blue" as const, ...patch,
});
const task = (id: string, patch: object = {}) => ({
  id, title: `Task ${id}`, category: "Work", duration: "15m", done: false, starred: false, ...patch,
});
const local = (ms: number) => {
  const d = new Date(ms);
  return `${toKey(d)} ${d.toTimeString().slice(0, 5)}`;
};
const show = (state: PlannerState, now = MORNING, kinds: NudgeKind[] = KINDS) =>
  buildReminders(state, now, kinds).map((r) => `${local(r.at)} ${r.title}`);

beforeEach(() => { process.env.TZ = "Asia/Kolkata"; });
afterEach(() => { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; });

describe("blocks and appointments", () => {
  it("come 45 minutes early and say the start time", () => {
    const [item] = buildReminders(quiet({ blocks: [block(14 * 60)] }), MORNING, KINDS);
    expect(item).toEqual({
      id: `block:b1:${TODAY}`, at: at(TODAY, "13:15"), kind: "block", title: "Dentist at 14:00", body: "Room 2",
    });
  });

  it("stay between 8:00 and 22:00, or are left out", () => {
    const times = (start: number) => show(quiet({ blocks: [block(start)] }));
    expect(times(7 * 60)).toEqual([]);
    expect(times(8 * 60 + 25)).toEqual([]); // could arrive after the start
    expect(times(8 * 60 + 30)).toEqual([`${TODAY} 08:00 Dentist at 08:30`]);
    expect(times(22 * 60 + 30)).toEqual([`${TODAY} 21:30 Dentist at 22:30`]);
    expect(times(23 * 60)).toEqual([]);
    // Thirty minutes late is still before the start and before 22:00
    for (let start = 0; start < 1440; start += 5) {
      for (const r of buildReminders(quiet({ blocks: [block(start)] }), at(TODAY, "00:00"), KINDS)) {
        const late = (r.at - at(TODAY, "00:00")) / 60_000 + 30;
        expect(late).toBeLessThanOrEqual(Math.min(start, 22 * 60));
      }
    }
  });

  it("belong to today only; later days come from the calendar", () => {
    const state = quiet({
      blocks: [block(14 * 60), block(15 * 60, { id: "b2", done: true })],
      calendarEvents: [
        event("2026-12-30", { time: "09:30" }),
        event("2026-12-30", { id: "e2" }), // all day: no time to tell
        event("2026-12-30", { id: "e3", time: "10:00", done: true }),
        event("2027-01-05", { id: "e4", time: "10:00" }), // after the seven days
        event(TODAY, { id: "e5", title: "Dentist", time: "14:00" }), // the same as the block
        event(TODAY, { id: "e6", title: "Odd", time: "later" }),
      ],
    });
    expect(show(state)).toEqual([`${TODAY} 13:15 Dentist at 14:00`, "2026-12-30 08:45 Lunch at 09:30"]);
  });
});

describe("bills", () => {
  it("come at 9:00 the day before and on the day, in rupees", () => {
    const items = buildReminders(quiet({ bills: [bill(30)] }), MORNING, KINDS);
    expect(items.map((r) => [local(r.at), r.title])).toEqual([
      ["2026-12-29 09:00", "Rent is due tomorrow"],
      ["2026-12-30 09:00", "Rent is due today"],
    ]);
    expect(items[0].body).toBe("₹1,20,000 · 30 Dec · mark it paid in Money");
    expect(JSON.stringify(items)).not.toContain("$");
  });

  it("cross into the next month, whatever was paid this month", () => {
    const lines = ["2026-12-31 09:00 Rent is due tomorrow", "2027-01-01 09:00 Rent is due today"];
    expect(show(quiet({ bills: [bill(1)] }))).toEqual(lines);
    expect(show(quiet({ bills: [bill(1, { paid: true, paidMonth: "2026-12" })] }))).toEqual(lines);
    expect(show(quiet({ bills: [bill(1, { paidMonth: "2027-01" })] }))).toEqual([]);
  });

  it("are silent once paid", () => {
    expect(show(quiet({ bills: [bill(30, { paid: true, paidMonth: "2026-12" })] }))).toEqual([]);
  });

  it("due on the 31st fall on the last day of a short month", () => {
    const state = quiet({ bills: [bill(31)] }, "2027-02-25");
    expect(show(state, at("2027-02-25", "07:00"))).toEqual([
      "2027-02-27 09:00 Rent is due tomorrow",
      "2027-02-28 09:00 Rent is due today",
    ]);
  });
});

it("birthdays come the day before and on the day", () => {
  const person = { id: "p", name: "Ana", dateLabel: "", turns: 34, daysLeft: 4, tone: "pink" as const, gifts: [{ id: "g", text: "Book", done: true }] };
  const items = buildReminders(quiet({ birthdays: [person] }), MORNING, KINDS);
  expect(items.map((r) => `${local(r.at)} ${r.title}`)).toEqual([
    "2026-12-31 09:00 Ana's birthday is tomorrow",
    "2027-01-01 09:00 Ana's birthday is today",
  ]);
  expect(items[1].body).toBe("Turns 34 · 1 of 1 gift ideas done");
});

describe("to-dos", () => {
  it("carry over, and dated ones join on their day", () => {
    const state = quiet({ tasks: [task("a"), task("b", { done: true })], laterTasks: [task("c", { date: "2026-12-30" })] });
    const items = buildReminders(state, MORNING, KINDS);
    expect(items).toHaveLength(7);
    expect(items.map((r) => r.title).slice(0, 3)).toEqual(["1 to-do still open", "1 to-do still open", "2 to-dos still open"]);
    expect(items[2]).toMatchObject({ at: at("2026-12-30", "18:00"), body: "Task a, Task c" });
  });

  it("are silent on days with none, and count calendar tasks on their day only", () => {
    const state = quiet({ tasks: [task("a", { done: true })], calendarEvents: [event("2026-12-29", { kind: "task" })] });
    expect(show(state)).toEqual(["2026-12-29 18:00 1 to-do still open"]);
  });
});

it("habits, focus and plants look at each day", () => {
  const habit = { ...createInitialState(TODAY).habits[0], name: "Read", days: [true, false, false, false, false, false, false], doneToday: true };
  const plant = { id: "m", name: "Monty", everyDays: 7, daysUntilWater: 5, kind: "monstera" as const };
  const state = quiet({ habits: [habit], focusSessionsDone: 1, focusSessionsTotal: 1, plants: [plant] });
  const lines = show(state);
  expect(lines.filter((l) => l.includes("habit"))).toHaveLength(6); // not today
  expect(lines.filter((l) => l.includes("focus"))[0]).toBe("2026-12-29 11:00 No focus session yet");
  const plants = buildReminders(state, MORNING, ["plant"]);
  expect(plants.map((r) => [local(r.at), r.body])).toEqual([
    ["2027-01-02 09:00", "Water due today"],
    ["2027-01-03 09:00", "1 day overdue"],
  ]);
});

it("water is for today only, under the goal and not right after a glass", () => {
  const state = quiet({ waterGlasses: 3, waterLastTime: "11:00" });
  const items = buildReminders(state, at(TODAY, "11:01"), KINDS);
  expect(items.map((r) => local(r.at))).toEqual(["14:00", "16:00", "18:00", "20:00"].map((t) => `${TODAY} ${t}`));
  expect(items[0].body).toBe("3 of 8 glasses so far");
  expect(show(quiet())).toEqual([]);
});

it("only the allowed kinds are listed, and none for none", () => {
  const demo = createInitialState(TODAY);
  expect(new Set(buildReminders(demo, MORNING, ["bill", "task"]).map((r) => r.kind))).toEqual(new Set(["bill", "task"]));
  expect(buildReminders(demo, MORNING, [])).toEqual([]);
});

it("a planner left open since yesterday is rolled to today first", () => {
  const state = quiet({ blocks: [block(14 * 60)], tasks: [task("a")], waterGlasses: 0 }, addDays(TODAY, -1));
  const lines = show(state);
  expect(lines.some((l) => l.includes("Dentist"))).toBe(false);
  expect(lines[0]).toBe(`${TODAY} 10:00 Time for a glass of water`);
  expect(lines.at(-1)).toBe("2027-01-03 18:00 1 to-do still open");
});

describe("limits", () => {
  it("40 items, sorted, in hours, with short texts and separate ids", () => {
    const demo = createInitialState(TODAY);
    const long = "🙂".repeat(300);
    const state = { ...demo, waterGlasses: 0, waterLastTime: "", tasks: [task("a", { title: long })], bills: demo.bills.map((b) => ({ ...b, name: long })), blocks: [block(600, { title: long, subtitle: long })] };
    const all = planReminders(state, MORNING);
    expect(all.length).toBeGreaterThan(40);
    const items = buildReminders(state, MORNING, KINDS);
    expect(items).toHaveLength(40);
    expect(items.map((r) => r.at)).toEqual(items.map((r) => r.at).sort((a, b) => a - b));
    expect(new Set(all.map((r) => r.id)).size).toBe(all.length);
    for (const r of all) {
      expect(r.title.length).toBeLessThanOrEqual(80);
      expect(r.body.length).toBeLessThanOrEqual(160);
      expect(`${r.title}${r.body}`.isWellFormed()).toBe(true);
      const d = new Date(r.at);
      expect(d.getHours()).toBeGreaterThanOrEqual(8);
      expect(d.getHours() * 60 + d.getMinutes()).toBeLessThanOrEqual(21 * 60 + 30);
    }
    expect(all.find((r) => r.kind === "block")!.title).toMatch(/… at 10:00$/);
  });

  it("clock changes keep the wall time", () => {
    for (const [tz, day, hours] of [["America/New_York", "2027-03-13", 23], ["America/New_York", "2027-11-06", 25]] as const) {
      process.env.TZ = tz;
      const items = buildReminders(quiet({ tasks: [task("a")] }, day), at(day, "07:00"), KINDS);
      expect(items.every((r) => local(r.at).endsWith("18:00"))).toBe(true);
      expect((items[1].at - items[0].at) / 3_600_000).toBe(hours);
    }
  });
});

describe("refreshing a stored list", () => {
  const state = quiet({ blocks: [block(14 * 60)], tasks: [task("a")] });
  const stored = (items = buildReminders(state, MORNING, KINDS)): DeviceDoc => ({
    uid: "u", endpoint: "https://push", p256dh: "p", auth: "a", kinds: KINDS, zone: "Asia/Kolkata", items, nextAt: items[0]?.at ?? null, updatedAt: 1,
  });

  it("changes nothing when nothing changed, whatever the order of the fields", () => {
    const doc = stored();
    doc.items = doc.items.map(({ title, id, body, kind, at }) => ({ title, id, body, kind, at }));
    expect(refreshDevice(doc, state, at(TODAY, "12:00"))).toBeNull();
    expect(refreshDevice(doc, { ...state, xp: 50 }, at(TODAY, "12:00"))).toBeNull();
  });

  it("keeps one that is due but unsent, and never brings back a sent one", () => {
    const now = at(TODAY, "13:40");
    expect(refreshDevice(stored(), state, now)).toBeNull();
    const sent = stored(stored().items.slice(1));
    expect(refreshDevice(sent, state, now)).toBeNull();
    const more = refreshDevice(sent, { ...state, tasks: [task("a"), task("b")] }, now)!;
    expect(more.items.some((r) => r.kind === "block")).toBe(false);
  });

  it("one moved to an earlier time is not sent as if it were late", () => {
    const evening = quiet({ blocks: [block(18 * 60)] });
    const now = at(TODAY, "13:58");
    const next = refreshDevice(stored(buildReminders(evening, MORNING, KINDS)), quiet({ blocks: [block(14 * 60)] }), now)!;
    expect(next.items).toEqual([]);
  });

  it("writes exactly the agreed fields", () => {
    const doc = { ...stored(), extra: 1 } as DeviceDoc;
    const next = refreshDevice(doc, quiet(), MORNING)!;
    expect(next).toEqual({ uid: "u", endpoint: "https://push", p256dh: "p", auth: "a", kinds: KINDS, zone: "Asia/Kolkata", items: [], nextAt: null, updatedAt: MORNING });
    expect(refreshDevice(stored(), state, MORNING, { kinds: ["task"], zone: "Asia/Kolkata" })!.items.every((r) => r.kind === "task")).toBe(true);
  });
});

describe("a device in another zone", () => {
  /** One synced planner, last used on `day`, as a phone in India and a laptop in New York hold it at the same moment. */
  const fromBoth = (utc: string, zone: string, day: string) => {
    const demo = createInitialState(day);
    const bills = [...demo.bills, bill(1, { paid: true, paidMonth: day.slice(0, 7) })];
    const planner = { ...demo, bills, tasks: [task("a"), task("b", { done: true })], laterTasks: [task("c", { date: addDays(day, 1) })] };
    return ["Asia/Kolkata", "America/New_York"].map((tz) => {
      process.env.TZ = tz;
      const now = Date.parse(utc);
      return planReminders(rollTo(planner, toKey(new Date(now))), now, KINDS, zone);
    });
  };

  it("gets its own hours, whoever writes the list", () => {
    process.env.TZ = "America/New_York";
    const items = planReminders(quiet({ bills: [bill(30)] }), Date.parse("2026-12-28T14:00Z"), KINDS, "Asia/Kolkata");
    expect(items.map((r) => new Date(r.at).toISOString())).toEqual(["2026-12-29T03:30:00.000Z", "2026-12-30T03:30:00.000Z"]); // 9:00 in India
  });

  it("both write the same list, also while their dates differ", () => {
    for (const [utc, day] of [["2026-12-28T14:00Z", "2026-12-28"], ["2026-12-28T20:00Z", "2026-12-28"], ["2026-12-31T20:00Z", "2026-12-31"]]) {
      for (const zone of ["Asia/Kolkata", "America/New_York"]) {
        const [india, newYork] = fromBoth(utc, zone, day);
        expect(india.length).toBeGreaterThan(10);
        expect(newYork).toEqual(india);
      }
    }
  });

  it("a day behind, it still has that day's evening", () => {
    // 01:30 on the 29th in India, 15:00 on the 28th in New York
    const state = quiet({ tasks: [task("a")] }, "2026-12-29");
    const [first] = buildReminders(state, Date.parse("2026-12-28T20:00Z"), ["task"], "America/New_York");
    expect(first).toMatchObject({ id: "task:2026-12-28", at: Date.parse("2026-12-28T23:00Z") });
  });

  it("clock changes there keep its hours too", () => {
    const items = planReminders(quiet({ tasks: [task("a")] }, "2027-03-13"), Date.parse("2027-03-13T15:00Z"), KINDS, "America/New_York");
    expect(items.slice(0, 2).map((r) => new Date(r.at).toISOString())).toEqual(["2027-03-13T23:00:00.000Z", "2027-03-14T22:00:00.000Z"]);
  });
});
