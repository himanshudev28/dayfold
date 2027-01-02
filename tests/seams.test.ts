import { createElement, Fragment, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { addEvent, addExpense, addGoal, addNote, addPages, addTask, DEFAULT_TASK_LENGTH, setBookPage } from "../src/lib/add";
import { ItemEditor } from "../src/components/shared/ItemEditor";
import { EmptyLine } from "../src/components/shared/EmptyLine";
import { isUntouchedDemo } from "../src/lib/cloud/shape";
import { itemExists, saveItem } from "../src/lib/items";
import { plannerMode, showsDemo } from "../src/lib/mode";
import { budgetOf, resetBudget } from "../src/lib/money";
import { removeOwn, restoreItem } from "../src/lib/remove";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import { PlannerProvider, usePlanner } from "../src/lib/store";
import { useMediaQuery } from "../src/lib/useMediaQuery";

/* The form is tried without the drawer around it, which draws nothing on a server */
const shown = vi.hoisted(() => ({ planner: null as object | null }));
vi.mock("@/lib/store", async (load) => {
  const real = await load<typeof import("../src/lib/store")>();
  return { ...real, usePlanner: () => shown.planner ?? real.usePlanner() };
});
vi.mock("@/components/shared/Drawers", () => ({
  DrawerShell: ({ children }: { children: ReactNode }) => createElement(Fragment, null, children),
}));

const TODAY = "2027-01-01";
const demo = createInitialState(TODAY);
const empty = createEmptyState(TODAY);

describe("whose planner is on screen", () => {
  const guest = { owner: "guest", account: null, signedInHint: false, syncStatus: "off" as const };
  const account = { uid: "u1" };

  it.each([
    ["a visitor", guest, "guest"],
    ["a signed-in copy", { ...guest, owner: "u1", account, signedInHint: true, syncStatus: "saved" as const }, "own"],
    ["a copy shown before sign-in has answered", { ...guest, owner: "u1", signedInHint: true, syncStatus: "starting" as const }, "own"],
    ["a copy, offline", { ...guest, owner: "u1", signedInHint: true, syncStatus: "offline" as const }, "own"],
    ["a hint with no copy", { ...guest, signedInHint: true }, "loading"],
    ["a hint with no copy, offline", { ...guest, signedInHint: true, syncStatus: "offline" as const }, "loading"],
    ["a hint with no copy, failed", { ...guest, signedInHint: true, syncStatus: "error" as const }, "loading"],
    ["an account still opening", { ...guest, account, syncStatus: "starting" as const }, "loading"],
    ["the first sign-in question", { ...guest, account, syncStatus: "starting" as const, signedInHint: true }, "loading"],
    ["sync starting", { ...guest, syncStatus: "starting" as const }, "loading"],
    ["signed out, Firebase unreachable", { ...guest, syncStatus: "offline" as const }, "guest"],
  ])("%s", (_, input, mode) => {
    expect(plannerMode(input)).toBe(mode);
  });

  it("shows the demo only to a guest whose planner began as it", () => {
    expect(showsDemo("guest", demo)).toBe(true);
    expect(showsDemo("guest", empty)).toBe(false);
    expect(showsDemo("own", demo)).toBe(false);
    expect(showsDemo("loading", demo)).toBe(false);
  });

  it("is a guest with the demo in the first render, on the server as in the browser", () => {
    const Probe = () => {
      const { mode, demo, hydrated } = usePlanner();
      return createElement("p", null, `${mode} ${demo} ${hydrated}`);
    };
    const html = renderToStaticMarkup(createElement(PlannerProvider, null, createElement(Probe)));
    expect(html).toBe("<p>guest true false</p>");
  });
});

describe("the budget", () => {
  it("is the one that was set, in the demo or not", () => {
    const set = { monthBudget: 30000, dailyBudget: 500 };
    expect(budgetOf(set, false)).toEqual({ month: 30000, day: 500 });
    expect(budgetOf(set, true)).toEqual({ month: 30000, day: 500 });
  });

  it("is the demo's own figures in the demo, and none for anyone else until it is set", () => {
    expect(budgetOf(demo, true)).toEqual({ month: 45000, day: demo.dailyBudget });
    // The demo's month budget is a figure of the planner, so it goes wherever the planner goes
    expect(budgetOf(demo, false)).toEqual({ month: 45000, day: demo.dailyBudget });
    expect(budgetOf(empty, false)).toBeNull();
  });

  it("keeps a fresh demo's own figure on reset", () => {
    const here = { monthBudget: 30000 };
    expect(resetBudget({ monthBudget: 45000 }, here).monthBudget).toBe(45000);
    expect(resetBudget(createInitialState(TODAY), here).monthBudget).toBe(45000);
    // With none ever set, none is written; the demo keeps its own and stays untouched
    expect(resetBudget(createEmptyState(TODAY), createEmptyState(TODAY)).monthBudget).toBeUndefined();
    const fresh = resetBudget(createInitialState(TODAY), createEmptyState(TODAY));
    expect(fresh.monthBudget).toBe(45000);
    expect(isUntouchedDemo(fresh)).toBe(true);
  });
});

describe("adding", () => {
  it("puts a task on today, or keeps it for its day", () => {
    const now = addTask(empty, { id: "a", title: "  Call Ma  " });
    expect(now.tasks).toEqual([{ id: "a", title: "Call Ma", category: "Work", duration: DEFAULT_TASK_LENGTH, done: false, starred: false, date: now.currentDate }]);
    expect(DEFAULT_TASK_LENGTH).toBe("30m");
    expect(addTask(empty, { id: "a", title: "x", date: "2026-12-31" }).tasks[0]).toHaveProperty("date", empty.currentDate);
    const later = addTask(addTask(empty, { id: "b", title: "B", date: "2027-01-09" }), { id: "c", title: "C", date: "2027-01-03" });
    expect(later.tasks).toEqual([]);
    expect(later.laterTasks.map((t) => [t.id, t.date])).toEqual([["c", "2027-01-03"], ["b", "2027-01-09"]]);
    expect(addTask(empty, { id: "a", title: "   " })).toBe(empty);
  });

  it("puts an event at the end of the calendar, with its length only when it is not an hour", () => {
    const base = { title: "Dentist", date: TODAY, category: "Health" as const, kind: "event" as const };
    const one = (more: { time?: string; durationMin?: number }) =>
      addEvent(empty, { id: "e", ...base, ...more }).calendarEvents.at(-1);
    expect(one({})).toEqual({ id: "e", ...base, tone: "green" });
    expect(one({ time: "17:00", durationMin: 60 })).toEqual({ id: "e", ...base, tone: "green", time: "17:00" });
    expect(one({ time: "17:00", durationMin: 90 })).toMatchObject({ time: "17:00", durationMin: 90 });
    expect(one({ durationMin: 90 })).not.toHaveProperty("durationMin");
  });

  it("puts a receipt first, and takes none without a name or an amount", () => {
    const first = addExpense(empty, { id: "1", label: " Chai ", amount: 20, category: "Food", time: "09:00" });
    const both = addExpense(first, { id: "2", label: "Auto", amount: 80.5, category: "Transport", time: "09:30" });
    expect(both.expenses.map((e) => [e.id, e.label, e.amount])).toEqual([["2", "Auto", 80.5], ["1", "Chai", 20]]);
    for (const bad of [{ label: " ", amount: 5 }, { label: "x", amount: 0 }, { label: "x", amount: NaN }]) {
      expect(addExpense(empty, { id: "3", category: "Food", time: "10:00", ...bad })).toBe(empty);
    }
  });

  it("puts a note at the end, unless it is blank", () => {
    expect(addNote(empty, { id: "n", time: "10:00", text: " Hello " }).notes).toEqual([{ id: "n", time: "10:00", text: "Hello" }]);
    expect(addNote(empty, { id: "n", time: "10:00", text: "  " })).toBe(empty);
  });

  it("selects a new goal and gives it a first milestone", () => {
    const next = addGoal(empty, { id: "g", milestoneId: "m", title: "Run a half marathon", tagline: "" });
    expect(next.selectedGoalId).toBe("g");
    expect(next.goals.at(-1)).toEqual({
      id: "g", shortTitle: "Run a half mar", title: "Run a half marathon", tagline: "One step at a time", tone: "blue",
      milestones: [{ id: "m", text: "First small milestone", done: false }],
    });
  });

  it("logs pages in the book being read, within its pages", () => {
    const book = demo.books.find((b) => b.status === "reading")!;
    const page = (s: typeof demo) => s.books.find((b) => b.id === book.id)!.currentPage;
    expect(page(addPages(demo, 10))).toBe(book.currentPage + 10);
    expect(page(addPages(demo, 100000))).toBe(book.pages);
    expect(page(setBookPage(demo, book.id, -3))).toBe(0);
    expect(addPages(empty, 10)).toBe(empty);
  });
});

describe("one's own gym exercises", () => {
  const add = { kind: "exercise" as const, values: { name: "Squat", detail: "3 × 12 reps", sets: 3 } };
  // A new account still starts with the demo's exercises, so start from none
  const none = { ...empty, exercises: [] };
  const saved = saveItem(none, add, () => "ex-own")!;

  it("are added, and changed without losing today's ticks", () => {
    expect(saved.exercises).toEqual([expect.objectContaining({ id: "ex-own", name: "Squat", detail: "3 × 12 reps", muscles: [], sets: [false, false, false] })]);
    const ticked = { ...saved, exercises: [{ ...saved.exercises[0], sets: [true, false, true] }] };
    const more = saveItem(ticked, { ...add, id: "ex-own", values: { name: "Squats", detail: "", sets: 4 } }, () => "no")!;
    expect(more.exercises[0]).toMatchObject({ id: "ex-own", name: "Squats", detail: "", sets: [true, false, true, false] });
    expect(itemExists(more, { kind: "exercise", id: "ex-own" })).toBe(true);
    expect(saveItem(none, { ...add, id: "gone" }, () => "no")).toBeNull();
  });

  it("are deleted, and put back where they were", () => {
    const { state, removed } = removeOwn(demo, "exercise", demo.exercises[1].id)!;
    expect(state.exercises).toHaveLength(demo.exercises.length - 1);
    expect(restoreItem(state, removed).exercises).toEqual(demo.exercises);
  });

  it("have a form, for a new one and for one that is there", () => {
    const form = (editing: object) => {
      shown.planner = { state: saved, editing, todayKey: TODAY, setEditing: () => {} };
      const html = renderToStaticMarkup(createElement(ItemEditor));
      shown.planner = null;
      return html;
    };
    const fresh = form({ kind: "exercise" });
    expect(fresh).toContain("New exercise");
    expect(fresh).toContain("Add exercise");
    const edit = form({ kind: "exercise", id: "ex-own" });
    expect(edit).toContain('value="Squat"');
    // The Reps field holds the count out of "3 × 12 reps"
    expect(edit).toContain('value="12"');
    expect(edit).toContain('aria-label="Delete exercise"');
  });
});

describe("new shared pieces", () => {
  it("shows an empty line with at most one action", () => {
    const bare = renderToStaticMarkup(createElement(EmptyLine, null, "Nothing yet."));
    expect(bare).toContain("Nothing yet.");
    expect(bare).not.toContain("<button");
    const offer = renderToStaticMarkup(createElement(EmptyLine, { action: { label: "Add one", onClick() {} } } as Parameters<typeof EmptyLine>[0], "Nothing yet."));
    expect(offer.match(/<button/g)).toHaveLength(1);
    expect(offer).toContain(">Add one</button>");
  });

  it("answers the server's value for a media query in a first render", () => {
    const Probe = () => createElement("p", null, `${useMediaQuery("(min-width: 1px)")} ${useMediaQuery("x", true)}`);
    expect(renderToStaticMarkup(createElement(Probe))).toBe("<p>false true</p>");
  });
});
