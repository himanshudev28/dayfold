/* Today: what the demo shows, and what a person's own planner shows with nothing, or little, in it. */
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";
import { fakePlanner } from "./helpers/planner";

const planner = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/lib/store", async (load) => ({
  ...(await load<typeof import("../src/lib/store")>()),
  usePlanner: () => planner.value,
}));

beforeEach(() => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem() {}, removeItem() {} });
});

const TODAY = "2027-01-01";

const text = (View: ComponentType, state: PlannerState, owner = "guest") => {
  planner.value = fakePlanner(state, { owner });
  return renderToStaticMarkup(createElement(View))
    .replace(/<[^>]+>/g, "|")
    .replace(/\|+/g, "|")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&");
};

describe("Today", async () => {
  const { TodayView } = await import("../src/components/views/TodayView");
  const demo = createInitialState(TODAY);
  const empty = createEmptyState(TODAY);
  const emptyLines = ["Nothing on the list.", "Nothing needs you right now.", "No tasks yet.", "Just focus (no task)", "Nothing planned yet."];

  it("shows the demo as full as before", () => {
    const page = text(TodayView, demo);
    for (const t of emptyLines) expect(page).not.toContain(t);
    for (const t of ["|of ₹1,500|", "The Monsoon Clockmaker", "monsoon-clockmaker", "TOP THREE", "LATER TODAY"]) {
      planner.value = fakePlanner(demo);
      expect(t === "monsoon-clockmaker" ? renderToStaticMarkup(createElement(TodayView)) : page).toContain(t);
    }
    expect(page).not.toContain("Set a budget");
  });

  it("shows an empty account its empty lines and no figure it never gave", () => {
    const page = text(TodayView, empty, "u1");
    for (const t of emptyLines) expect(page).toContain(t);
    for (const t of ["Set a budget", "|₹0 spent today|", "|No book yet|", "|add a book|", "No steps logged yet", "no trip planned", "No birthdays added"])
      expect(page).toContain(t);
    // The demo's budget, a fraction of no book, and headings over nothing
    for (const t of ["₹1,500", "p. 0/", "|0|%|", "TOP THREE", "LATER TODAY", "All clear."]) expect(page).not.toContain(t);
    expect(page).toContain("Add your first habit");
  });

  it("asks for a budget until one is set, and counts the day's spending", () => {
    const spent = { ...empty, expenses: [{ id: "x", title: "Tea", amount: 20, category: "Food", time: "09:00" }] } as unknown as PlannerState;
    expect(text(TodayView, spent, "u1")).toContain("|₹20 spent today|");
    const set = text(TodayView, { ...spent, monthBudget: 3000, dailyBudget: 100 }, "u1");
    expect(set).toContain("|₹80|of ₹100|");
    expect(set).not.toContain("Set a budget");
  });

  it("keeps the demo's figures out of a signed-in planner that brought the demo over, until a budget is set", () => {
    // A demo from before it had a month's budget. Today's carries its ₹45,000 along with everything else
    const { monthBudget, ...older } = demo;
    expect(monthBudget).toBe(45000);
    expect(text(TodayView, older, "u1")).toContain("Set a budget");
  });

  it("gives a person's own book with no picture none of the demo's", () => {
    const book = { id: "own", title: "My book", author: "Me", initials: "M", pages: 200, currentPage: 50, status: "reading", spineColor: "#000", height: 140 };
    planner.value = fakePlanner({ ...empty, books: [book] } as unknown as PlannerState, { owner: "u1" });
    const html = renderToStaticMarkup(createElement(TodayView));
    expect(html).toContain("My book");
    expect(html).not.toContain("/covers/");
  });
});
