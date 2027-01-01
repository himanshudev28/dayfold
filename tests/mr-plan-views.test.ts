import { createElement, isValidElement, type ComponentType, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { rollTo, tickBill } from "../src/lib/day";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import type { BillItem, CalendarEvent, GoalItem, PlannerState, ScheduleBlock } from "../src/lib/types";
import { GoalDetailDrawer } from "../src/components/shared/Drawers";
import { buildItems, CalendarView } from "../src/components/views/CalendarView";
import { PlansView } from "../src/components/views/PlansView";
import { DayTimeline, NeedsAttention, TodayView } from "../src/components/views/TodayView";

const shown = vi.hoisted(() => ({ planner: {} as Record<string, unknown> }));
vi.mock("@/lib/store", async (load) => ({
  ...(await load<typeof import("../src/lib/store")>()),
  usePlanner: () => shown.planner,
}));
// There is no page to read aloud to
vi.mock("@/components/shared/announce", async (load) => ({
  ...(await load<typeof import("../src/components/shared/announce")>()),
  announce: () => {},
}));

const TODAY = "2026-12-27";

const plain = (html: string) =>
  html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replace(/&#x27;/g, "'").replace(/&amp;/g, "&");

/** The page as text, with every tag taken out. */
const page = (View: ComponentType, state: PlannerState) => plain(markup(View, state));

/** What the page asked of the planner: [action, ...arguments]. */
let asked: unknown[][] = [];

function markup(View: ComponentType, state: PlannerState) {
  asked = [];
  shown.planner = new Proxy({ state, todayKey: state.currentDate, greetName: "" } as Record<string, unknown>, {
    get: (known, name: string) => (name in known ? known[name] : (...args: unknown[]) => void asked.push([name, ...args])),
  });
  return renderToStaticMarkup(createElement(View));
}

type El = ReactElement<Record<string, unknown> & { children?: ReactNode }>;
const elements = (node: ReactNode): El[] =>
  Array.isArray(node) ? node.flatMap(elements) : isValidElement(node) ? [node as El, ...elements((node as El).props.children)] : [];
const words = (node: ReactNode): string =>
  Array.isArray(node) ? node.map(words).join("") : isValidElement(node) ? words((node as El).props.children) : typeof node === "boolean" ? "" : String(node ?? "");

/** Uses the page's own handlers, one step per render, and returns the page as it is after them. */
function drive(View: () => ReactNode, state: PlannerState, ...steps: ((find: (match: (el: El) => boolean) => El) => void)[]) {
  let step = 0;
  return markup(() => {
    const tree = View();
    const find = (match: (el: El) => boolean) => {
      const el = elements(tree).find(match);
      if (!el) throw new Error(`step ${step}: not on the page`);
      return el;
    };
    if (step < steps.length) steps[step++](find);
    return tree;
  }, state);
}
const click = (match: (el: El) => boolean) => (find: (match: (el: El) => boolean) => El) =>
  (find(match).props.onClick as (e: object) => void)({ stopPropagation() {}, preventDefault() {} });
const button = (label: string) => (el: El) =>
  typeof el.props.onClick === "function" && (el.props["aria-label"] === label || words(el) === label);

describe("Plans without a goal", () => {
  it("offers a new goal, and nothing to open that has no id", () => {
    const text = page(PlansView, createEmptyState(TODAY));
    expect(text).toContain("No goals yet");
    expect(text).toContain("New goal");
    expect(text).not.toContain("|Open|");
  });

  it("saves notes for a goal that is there, and never under an empty id", () => {
    const type = (goal: GoalItem, state: PlannerState) => {
      const body = elements(GoalDetailDrawer({ goal, onClose() {} })).find((el) => el.props.goal === goal)!;
      drive(() => (body.type as (props: object) => ReactNode)(body.props), state, (find) =>
        (find((el) => el.type === "textarea").props.onChange as (e: object) => void)({ target: { value: "Try again" } }),
      );
      return asked;
    };
    const demo = createInitialState(TODAY);
    expect(type(demo.goals[0], demo)).toEqual([["saveGoalExtras", "goal1", expect.objectContaining({ notes: "Try again" })]]);
    expect(type({ ...demo.goals[0], id: "", milestones: [] }, createEmptyState(TODAY))).toEqual([]);
  });
});

/** A calendar entry; the page's clock stands at 09:54 on the server. */
const entry = (id: string, title: string, more: Partial<CalendarEvent>): CalendarEvent => ({
  id, title, date: TODAY, category: "Me", tone: "violet", kind: "event", ...more,
});

describe("Calendar entries on Today", () => {
  const state = {
    ...createEmptyState(TODAY),
    calendarEvents: [
      entry("a", "Dentist", { time: "18:00" }),
      entry("b", "Buy stamps", { kind: "task" }),
      entry("c", "Post parcel", { kind: "task", date: "2026-12-26" }),
      entry("d", "Old and done", { kind: "task", date: "2026-12-26", done: true }),
      entry("e", "Next day", { kind: "task", date: "2026-12-28" }),
      entry("f", "Next day class", { date: "2026-12-28", time: "10:00" }),
    ],
  };
  const text = page(TodayView, state);

  it("puts today's timed events into the day", () => {
    expect(text).toContain("0 blocks · 1 event · 1h planned · next: |Dentist| in 8h 6m");
    expect(text).toContain("|18:00 · Calendar|");
    expect(text).toContain("|LEFT|1|/ 1|"); // the hero counts it as well
    expect(text).toContain("|Left today|1 thing|");
    expect(text).not.toContain("nothing left today");
    expect(text).not.toContain("Next day class");
  });

  it("lists calendar tasks due today, and missed ones until they are ticked", () => {
    expect(text).toContain("0 of 2 done");
    expect(text).toContain("|Buy stamps|");
    expect(text).toContain("|Post parcel|");
    expect(text).toContain("since 26 Dec");
    expect(text).not.toContain("Old and done");
    expect(text).not.toContain("|Next day|");
  });

  it("offers a way to plan a day that has nothing in it", () => {
    const empty = page(TodayView, createEmptyState(TODAY));
    expect(empty).toContain("|Add to today|");
    // An hour that is still to come: at 09:54, one that is over would mean tomorrow
    expect(empty).toContain("Nothing planned yet. Add something with a time, such as “Deep work at 10am”.");
    expect(text).not.toContain("Nothing planned yet.");
  });
});

const electricity: BillItem = {
  id: "el", name: "Electricity", initial: "E", dueLabel: "", dueDay: 28, amount: 64, paid: false, tone: "sun", since: TODAY,
};

describe("Bills in the Calendar", () => {
  const december = entry("el-dec", "Electricity", { date: "2026-12-28", kind: "bill", billId: "el", category: "Money" });
  const planner = (bill: Partial<BillItem>) => ({
    ...createEmptyState("2026-12-30"),
    bills: [{ ...electricity, ...bill }],
    calendarEvents: [december],
  });
  const onDec28 = (s: PlannerState) =>
    buildItems(s, s.currentDate, ["2026-12", "2027-01"]).get("2026-12-28")!.find((i) => i.id === "el-dec")!;
  const paid = planner({ paid: true, paidMonth: "2026-12" });

  it("keep last month's tick, whatever happens to this month's bill", () => {
    expect(onDec28(paid)).toMatchObject({ done: true, tickable: true });
    const january = rollTo(paid, "2027-01-01");
    expect(january.bills[0].paid).toBe(false);
    expect(onDec28(january).done).toBe(true);
    const bothPaid = { ...january, bills: [{ ...january.bills[0], paid: true, paidMonth: "2027-01" }] };
    expect(onDec28(bothPaid).done).toBe(true);
  });

  it("can be ticked only where the tick is for that month", () => {
    expect(onDec28(rollTo(paid, "2027-01-01"))).toMatchObject({ tickable: false, meta: "All day · Bill · Paid" });
    // A late payment is for the month that was missed, so that is where the tick is
    const january = rollTo(planner({}), "2027-01-01");
    const onJan28 = (s: PlannerState) =>
      buildItems(s, s.currentDate, ["2026-12", "2027-01"]).get("2027-01-28")!.find((i) => i.billId === "el" || i.id === "el")!;
    expect(onDec28(january)).toMatchObject({ done: false, tickable: true, meta: "All day · Bill · Not paid" });
    expect(onJan28(january)).toMatchObject({ done: false, tickable: false });
    const late = tickBill(january, "el");
    expect(onDec28(late)).toMatchObject({ done: true, tickable: false });
    expect(onJan28(late)).toMatchObject({ done: false, tickable: true });
  });
});

describe("A plan in This week", () => {
  const chips = [{ id: "w1", t: "Long run", c: "#3451e8" }, { id: "w2", t: "Call the bank", c: "#3451e8" }];
  const state = { ...createEmptyState(TODAY), weekPlan: { [TODAY]: chips } };
  const chip = (el: El) => el.props["data-chip"] === "w1";
  const thisWeek = click((el) => el.props.role === "tab" && words(el) === "This week");

  it("can be removed, and Undo brings it back", () => {
    drive(PlansView, state, thisWeek, click(chip), click(button("Remove Long run")));
    expect(asked[0]).toEqual(["setWeekPlan", TODAY, [chips[1]]]);
    const toast = asked.find(([name]) => name === "showToast")![1] as { action: { run: () => void } };
    asked = [];
    toast.action.run();
    // The pop-up goes too, or a second tap would add the plan twice
    expect(asked).toEqual([["setWeekPlan", TODAY, expect.arrayContaining([chips[0]])], ["dismissToast"]]);
  });

  it("can be renamed, but not to nothing", () => {
    const type = (value: string) => (find: (match: (el: El) => boolean) => El) =>
      (find((el) => el.props["aria-label"] === "Rename Long run").props.onBlur as (e: object) => void)({ target: { value } });
    drive(PlansView, state, thisWeek, click(chip), type("Long run 16k "));
    expect(asked).toEqual([["setWeekPlan", TODAY, [{ ...chips[0], t: "Long run 16k" }, chips[1]]]]);
    drive(PlansView, state, thisWeek, click(chip), type("  "));
    expect(asked).toEqual([]);
  });
});

describe("Trips", () => {
  const demo = createInitialState(TODAY);
  const trips = click((el) => el.props.role === "tab" && words(el).startsWith("Trips & events"));

  it("are the planner's own, under their own dates", () => {
    const text = plain(drive(PlansView, demo, trips));
    for (const { title, location } of demo.trips) {
      expect(text).toContain(`|${title}|`);
      expect(text).toContain(`|${location}|`);
    }
    expect(text).toContain("|Goa trip|11 Jan 2027|");
    expect(text).not.toContain("Ana's wedding");
    expect(text).not.toContain("Half marathon");
  });

  it("are none in a planner that has none", () => {
    const text = plain(drive(PlansView, createEmptyState(TODAY), trips));
    expect(text).toContain("|Trips & events|0|");
    expect(text).toContain("No trips planned yet.");
    expect(text).not.toContain("Goa trip");
  });

  it("keep the packing list in one place, so Today counts the same ticks", () => {
    const more = click((el) => el.props["aria-expanded"] === false);
    expect(plain(drive(NeedsAttention, demo, more))).toContain("Goa trip: 2 to pack");
    const packed = { ...demo, packed: { p1: true, p2: true, p3: true, p4: true } };
    expect(plain(drive(NeedsAttention, packed, more))).not.toContain("2 to pack");
  });

  it("do not flip back when a key is pressed on the packing list", () => {
    const press = (own: boolean) => (find: (match: (el: El) => boolean) => El) => {
      const card = {};
      const { onKeyDown } = find((el) => el.props.role === "button" && words(el).includes("PACKING LIST")).props;
      (onKeyDown as (e: object) => void)({ key: "Enter", currentTarget: card, target: own ? card : {}, preventDefault() {} });
    };
    expect(drive(PlansView, demo, trips, press(true))).toContain("rotateY(180deg)");
    expect(drive(PlansView, demo, trips, press(false))).not.toContain("rotateY(180deg)");
  });
});

describe("Needs attention", () => {
  const demo = createInitialState(TODAY);
  const more = click((el) => el.props["aria-expanded"] === false);
  /** The titles, in the order they are shown. */
  const titles = (html: string) => [...html.matchAll(/<span class="block truncate text-\[14px\][^>]*>([^<]*)/g)].map((m) => plain(m[1]));

  it("starts with the same five rows as before", () => {
    expect(titles(markup(NeedsAttention, demo))).toEqual([
      "Water Monty", "Water Fernanda", "Electricity · ₹64", "Book the boiler service", "Ana's birthday · turns 34",
    ]);
  });

  it("follows the days: what is due comes in, what is over goes", () => {
    const later = rollTo(demo, "2027-01-06");
    const rows = titles(drive(NeedsAttention, later, more));
    for (const due of ["Water Spike", "Water Sly", "Kiki's birthday · turns 9", "Call Sam", "Gym · ₹39"]) {
      expect(rows).toContain(due);
    }
    expect(rows.join()).not.toContain("Ana's birthday");
    // Later than the plants by what they are owed: the most overdue is first
    expect(rows[0]).toBe("Water Monty");
  });

  it("asks for a call as often as the contact's form says", () => {
    const person = (id: string, daysSince: number, everyDays?: number) => ({ id, name: id, daysSince, tone: "sky" as const, ...(everyDays && { everyDays }) });
    const contacts = [person("Rare", 20, 90), person("Often", 10, 3), person("Usual", 14)];
    expect(titles(markup(NeedsAttention, { ...createEmptyState(TODAY), contacts }))).toEqual(["Call Often", "Call Usual"]);
  });

  it("lists the chores you add yourself, and only yours", () => {
    const chore = (id: string, text: string, assigneeId: string) => ({ id, text, assigneeId, list: "chores" as const, done: false });
    const fresh = createEmptyState(TODAY);
    const sam = { ...fresh.family[0], id: "sam", name: "Sam" };
    const state = {
      ...fresh,
      family: [...fresh.family, sam],
      sharedLists: [chore("x1", "Buy light bulbs", fresh.family[0].id), chore("x2", "Mow the lawn", "sam")],
    };
    expect(titles(markup(NeedsAttention, state))).toEqual(["Buy light bulbs"]);
    // Sam's come to you once Sam is no longer in the family
    expect(titles(markup(NeedsAttention, { ...state, family: fresh.family }))).toEqual(["Buy light bulbs", "Mow the lawn"]);
    expect(page(NeedsAttention, fresh)).toContain("All clear.");
  });

  it("keeps a row in its place once it is ticked", () => {
    const watered = { ...demo, plants: demo.plants.map((p) => (p.id === "pl1" ? { ...p, daysUntilWater: p.everyDays } : p)) };
    const html = drive(NeedsAttention, demo, (find) => {
      click(button("Watered: Water Monty"))(find);
      shown.planner.state = watered;
    });
    expect(asked[0]).toEqual(["waterPlant", "pl1"]);
    expect(titles(html).slice(0, 2)).toEqual(["Water Monty", "Water Fernanda"]);
    expect(plain(html)).toContain("Watered · next in 4 days");
  });
});

describe("The week in the Calendar", () => {
  const week = (...calendarEvents: CalendarEvent[]) =>
    drive(CalendarView, { ...createEmptyState(TODAY), calendarEvents }, click(button("week")));
  const hours = (html: string) => [...html.matchAll(/style="top:\d+(?:px)?">(\d\d):00<\/span>/g)].map((m) => Number(m[1]));
  const drawn = (html: string, id: string) => new RegExp(`data-item="event-${id}"[^>]*style="[^"]*top:(\\d+)px;height:(\\d+)px`).exec(html);

  it("covers 07 to 23", () => {
    const html = week(entry("noon", "Lunch", { time: "12:00" }));
    expect(hours(html)).toEqual(Array.from({ length: 16 }, (_, i) => i + 7));
    expect(drawn(html, "noon")).not.toBeNull();
  });

  it("grows for an early or a late event, so none is left out", () => {
    const html = week(
      entry("cab", "Airport cab", { time: "05:00" }),
      entry("film", "Late movie", { time: "22:00" }),
      entry("last", "Night bus", { time: "23:30", date: "2026-12-26" }),
    );
    expect(hours(html)).toEqual(Array.from({ length: 19 }, (_, i) => i + 5));
    expect(drawn(html, "cab")!.slice(1)).toEqual(["1", "44"]);
    expect(drawn(html, "film")!.slice(1)).toEqual(["783", "44"]);
    expect(drawn(html, "last")!.slice(1)).toEqual(["852", "21"]);
  });
});

describe("Moving a block in Your day", () => {
  const block = (startMin: number, durationMin = 60): ScheduleBlock => ({
    id: "b8", title: "Read + wind down", startMin, durationMin, subtitle: "", tone: "violet", category: "Me",
  });
  /** Where the arrow key takes the block, or null when it stays. */
  const press = (key: string, b: ScheduleBlock) => {
    let to: number | null = null;
    const props = { blocks: [b], events: [], nowMin: 600, nowLabel: "10:00", onMove: (_: string, min: number) => (to = min), onOpen() {}, onOpenEvent() {} };
    drive(() => DayTimeline(props), createEmptyState(TODAY), (find) => {
      const { onKeyDown } = find((el) => String(el.props["aria-label"]).startsWith("Read + wind down")).props;
      (onKeyDown as (e: object) => void)({ key, preventDefault() {} });
    });
    return to;
  };

  it("goes on past 22:00, as far as the latest start there is", () => {
    expect(press("ArrowRight", block(14 * 60))).toBe(14 * 60 + 15);
    expect(press("ArrowRight", block(21 * 60))).toBe(21 * 60 + 15);
    expect(press("ArrowRight", block(21 * 60 + 45))).toBe(22 * 60);
    expect(press("ArrowRight", block(22 * 60))).toBeNull();
    expect(press("ArrowRight", block(20 * 60, 240))).toBeNull(); // it would end after midnight
  });

  it("never takes a late block back when it is moved later", () => {
    expect(press("ArrowRight", block(21 * 60 + 30))).toBe(21 * 60 + 45);
    expect(press("ArrowRight", block(22 * 60, 240))).toBeNull();
    expect(press("ArrowLeft", block(22 * 60, 240))).toBe(21 * 60 + 45);
  });
});

describe("Numbers and buttons on Today", () => {
  const demo = createInitialState(TODAY); // a Sunday
  const task = (id: string, duration: string, done = false) => ({ id, title: `Task ${id}`, category: "Work", duration, done, starred: true });
  const list = (...tasks: PlannerState["tasks"]) => ({ ...createEmptyState(TODAY), tasks });

  it("adds up the work that is left", () => {
    expect(page(TodayView, list(task("a", "1h 30m"), task("b", "15m"), task("c", "2h", true)))).toContain(
      "|1 of 3 done · about 1h 45m of work left|",
    );
    expect(page(TodayView, list(task("a", "15m", true)))).toContain("|1 of 1 done|");
    expect(page(TodayView, list())).toContain("|0 of 0 done|");
  });

  it("opens a task only when there is something inside, and shows its note", () => {
    const html = markup(TodayView, list(task("a", "15m"), { ...task("b", "15m"), note: "Prefer Tuesday morning." }));
    expect(html).not.toContain('aria-label="Details of Task a"');
    expect(html).toContain('aria-label="Details of Task b" aria-expanded="false"');
    const open = drive(TodayView, list({ ...task("b", "15m"), note: "Prefer Tuesday morning." }), click(button("Details of Task b")));
    expect(open).toContain("Prefer Tuesday morning.");
    expect(open).toContain('aria-label="Details of Task b" aria-expanded="true"');
  });

  it("names every habit letter, and leaves the days to come alone", () => {
    const wednesday = markup(TodayView, { ...createInitialState("2026-12-23") });
    const letters = [...wednesday.matchAll(/<button([^>]*aria-label="Read, [^>]*)>/g)].map((m) => m[1]);
    expect(letters).toHaveLength(7);
    expect(letters[1]).toContain('aria-label="Read, Tuesday 22 Dec"');
    expect(letters.map((l) => /aria-pressed="(true|false)"/.test(l))).toEqual(Array(7).fill(true));
    expect(letters.map((l) => l.includes("disabled="))).toEqual([false, false, false, true, true, true, true]);
  });

  it("shows no steps in the year of a planner that has none", () => {
    expect(page(PlansView, createEmptyState(TODAY))).toContain("|0|steps|");
    expect(page(PlansView, demo)).toContain("|41|steps|");
    const goal = { ...demo.goals[0], id: "goal-new", milestones: [{ id: "m1", text: "One", done: true }, { id: "m2", text: "Two", done: false }] };
    expect(page(PlansView, { ...createEmptyState(TODAY), goals: [goal] })).toContain("|1|steps|");
  });
});
