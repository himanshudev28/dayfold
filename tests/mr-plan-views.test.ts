import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { rollTo } from "../src/lib/day";
import { createEmptyState } from "../src/lib/seed";
import type { BillItem, CalendarEvent, PlannerState } from "../src/lib/types";
import { buildItems } from "../src/components/views/CalendarView";
import { PlansView } from "../src/components/views/PlansView";
import { TodayView } from "../src/components/views/TodayView";

const shown = vi.hoisted(() => ({ planner: {} as Record<string, unknown> }));
vi.mock("@/lib/store", async (load) => ({
  ...(await load<typeof import("../src/lib/store")>()),
  usePlanner: () => shown.planner,
}));

const TODAY = "2026-12-27";

/** The page as text, with every tag taken out. */
function page(View: ComponentType, state: PlannerState) {
  const html = markup(View, state);
  return html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
}

function markup(View: ComponentType, state: PlannerState) {
  // Every action the page asks for does nothing
  shown.planner = new Proxy({ state, todayKey: state.currentDate, greetName: "" } as Record<string, unknown>, {
    get: (known, name: string) => (name in known ? known[name] : () => {}),
  });
  return renderToStaticMarkup(createElement(View));
}

describe("Plans without a goal", () => {
  it("offers a new goal, and nothing to open that has no id", () => {
    const text = page(PlansView, createEmptyState(TODAY));
    expect(text).toContain("No goals yet");
    expect(text).toContain("New goal");
    expect(text).not.toContain("|Open|");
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
    expect(empty).toContain("Nothing planned yet.");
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

  it("cannot be ticked for a month that is over, as that would pay this month's", () => {
    expect(onDec28(rollTo(paid, "2027-01-01"))).toMatchObject({ tickable: false, meta: "All day · Bill · Paid" });
    const missed = onDec28(rollTo(planner({}), "2027-01-01"));
    expect(missed).toMatchObject({ done: false, tickable: false, meta: "All day · Bill · Not paid" });
  });
});
