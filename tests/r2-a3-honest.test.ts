/* Library, Journal and Plans: what the demo shows, and what a person's own planner shows. */
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addBook, finishedDay } from "../src/lib/books/model";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";
import { fakePlanner } from "./helpers/planner";

const planner = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
// Plans uses the store's newId too
vi.mock("@/lib/store", () => ({ usePlanner: () => planner.value, newId: (p: string) => `${p}-1` }));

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

describe("the Library", async () => {
  const { LibraryView } = await import("../src/components/views/LibraryView");
  const demo = createInitialState(TODAY);
  const built = ["Pages a day", "Last 12 weeks", "-day run", "Spanish", "Lesson", "At your pace", "pages a day", "Chapter "];

  it("shows the demo as full as before", () => {
    const page = text(LibraryView, demo);
    for (const t of built.filter((b) => b !== "Lesson")) expect(page).toContain(t);
    expect(page).toContain("Your shelf");
  });

  it("shows a signed-in planner that brought the demo over only what it holds", () => {
    const page = text(LibraryView, demo, "u1");
    for (const t of built) expect(page).not.toContain(t);
    expect(page).toContain("Your shelf");
    expect(page).toContain("pages left");
    // The 14 books finished before the shelf are the demo's
    const count = (p: string) => Number(/\|(\d+) books? this year/.exec(p)![1]);
    const read = demo.books.filter((b) => b.status === "read").length;
    expect(count(page)).toBeLessThanOrEqual(read);
  });

  it("asks an account with no book for the first one, and draws no empty shelf", () => {
    const page = text(LibraryView, createEmptyState(TODAY), "u1");
    expect(page).toContain("|Add your first book.|");
    expect(page).toContain("Reading goal");
    for (const t of [...built, "Your shelf", "Next up", "No book yet"]) expect(page).not.toContain(t);
  });

  it("keeps the real figures for a book of one's own", () => {
    const own = addBook(createEmptyState(TODAY), { id: "mine", title: "Mine", author: "Me", pages: 120, status: "reading" });
    const page = text(LibraryView, own, "u1");
    expect(page).toContain("|120 pages left|");
    expect(page).toContain("Your shelf");
    expect(page).not.toContain("Done by");
    expect(page).not.toContain("Add your first book.");
  });

  it("names a made-up finishing day in the demo only", () => {
    const seeded = demo.books.find((b) => b.id === "bk2")!;
    const made = createInitialState("2026-12-27");
    expect(finishedDay(made, seeded, true)).toBeDefined();
    expect(finishedDay(made, seeded)).toBeUndefined();
    expect(finishedDay(made, seeded, false)).toBeUndefined();
    expect(finishedDay(made, { ...seeded, finishedOn: "2026-05-01" } as typeof seeded, false)).toBe("2026-05-01");
  });
});

describe("the Journal", async () => {
  const { JournalView } = await import("../src/components/views/JournalView");
  const demo = createInitialState(TODAY);
  const logged = (p: string) => Number(/\|(\d+)\| days logged/.exec(p)![1]);

  it("shows the demo's year of moods to the demo only", () => {
    // Last year's pixels are behind the arrows, so look at the 30 days of the chart
    expect(text(JournalView, demo)).toMatch(/Average\|(<!-- -->)?\|?[1-5]\.\d/);
    // The demo's own six days have moods, so they are taken out to leave only the built-in year
    const days = Object.fromEntries(Object.entries(demo.days).map(([date, r]) => [date, { ...r, mood: null }]));
    expect(text(JournalView, { ...demo, days, todayMood: null }, "u1")).toContain("Average|–|");
  });

  it("counts only an account's own days", () => {
    const own = createEmptyState(TODAY);
    own.todayMood = 3;
    expect(logged(text(JournalView, own, "u1"))).toBe(1);
  });

  it("gives no average where nothing was logged", () => {
    expect(text(JournalView, createEmptyState(TODAY), "u1")).toContain("Average|–|");
  });
});

describe("Plans", async () => {
  const { PlansView } = await import("../src/components/views/PlansView");
  const demo = createInitialState(TODAY);

  it("draws the month chart for the demo, with the current month marked", () => {
    planner.value = fakePlanner(demo);
    const html = renderToStaticMarkup(createElement(PlansView));
    expect(html).toContain("Milestones this year");
    const marked = [...html.matchAll(/<text[^>]*fill="#e5486a"[^>]*>([A-Z][a-z]{2})<\/text>/g)].map((m) => m[1]);
    expect(marked).toEqual(["Jan"]);
  });

  it("counts an account's milestones in words instead", () => {
    const goal = { ...demo.goals[0], id: "goal-own", milestones: [{ id: "m1", text: "One", done: true }, { id: "m2", text: "Two", done: false }] };
    const page = text(PlansView, { ...createEmptyState(TODAY), goals: [goal] }, "u1");
    expect(page).toContain("|1 of 2 milestones done|");
    for (const t of ["Milestones this year", "running total", "|steps|", "No goals yet."]) expect(page).not.toContain(t);
    expect(text(PlansView, demo, "u1")).not.toContain("Milestones this year");
  });

  it("says there are no goals, and offers to add one", () => {
    const page = text(PlansView, createEmptyState(TODAY), "u1");
    expect(page).toContain("|No goals yet.|");
    expect(page).toContain("|Add a goal|");
    expect(page).toContain("No milestones yet.");
  });
});
