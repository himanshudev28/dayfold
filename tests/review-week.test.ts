import { describe, expect, it } from "vitest";
import { createEmptyState } from "../src/lib/seed";
import { blankRecord, rollTo } from "../src/lib/day";
import {
  discardWritten,
  priorityTasks,
  slotsOf,
  suggestions,
  toggleLine,
  weekLines,
  weekMoods,
  writeReview,
} from "../src/lib/review/week";
import type { PlannerState, TaskItem } from "../src/lib/types";

// A Wednesday; its week began on 21 Dec
const TODAY = "2026-12-23";
const MONDAY = "2026-12-21";
const NEXT = "2026-12-28";
const empty = () => createEmptyState(TODAY);
const task = (id: string, title: string, more: Partial<TaskItem> = {}): TaskItem => ({
  id, title, category: "Work", duration: "30m", done: false, starred: false, ...more,
});

describe("the week", () => {
  it("is empty for an empty account", () => {
    expect(weekMoods(empty())).toEqual([null, null, null, null, null, null, null]);
    expect(weekLines(empty())).toEqual([]);
    expect(suggestions(empty(), new Set(), ["", "", ""])).toEqual([]);
  });

  it("takes moods Monday to Sunday from the day records, and none from days to come or last week", () => {
    const state: PlannerState = {
      ...empty(),
      todayMood: 4,
      days: {
        "2026-12-20": { ...blankRecord("2026-12-20"), mood: 0 },
        "2026-12-21": { ...blankRecord("2026-12-21"), mood: 2 },
        "2026-12-24": { ...blankRecord("2026-12-24"), mood: 1 },
      },
    };
    expect(weekMoods(state)).toEqual([2, null, 4, null, null, null, null]);
  });

  it("lists each good thing of the week once, without blanks", () => {
    const state: PlannerState = {
      ...empty(),
      gratitude: ["Rain", "", " Tea "],
      days: { "2026-12-21": { ...blankRecord("2026-12-21"), gratitude: ["Tea", "A call", ""] } },
    };
    expect(weekLines(state)).toEqual(["Tea", "A call", "Rain"]);
  });

  it("puts a tapped line in and takes it out again, leaving typed words", () => {
    const with1 = toggleLine("Shipped it", "Tea");
    expect(with1).toBe("Shipped it\nTea");
    expect(toggleLine(with1, "Tea")).toBe("Shipped it");
    expect(toggleLine("", "Tea")).toBe("Tea");
  });

  it("suggests put-off milestones first, then open milestones, starred and overdue tasks, once each", () => {
    const ms = (id: string, text: string, done = false) => ({ id, text, done });
    const goal = (id: string, milestones: ReturnType<typeof ms>[]) =>
      ({ id, shortTitle: id, title: id, tagline: "", tone: "blue" as const, milestones });
    const state: PlannerState = {
      ...empty(),
      goals: [goal("a", [ms("1", "Old", true), ms("2", "Draft"), ms("3", "Send")]), goal("b", [ms("4", "Run 5k")])],
      tasks: [
        task("t1", "Pay rent", { starred: true }),
        task("t2", "Book dentist", { date: "2026-12-20" }),
        task("t3", "Plain"),
        task("t4", "Done star", { starred: true, done: true }),
        task("t5", "draft", { starred: true }),
      ],
    };
    expect(suggestions(state, new Set(["3"]), ["run 5k"]).map((s) => s.text)).toEqual(["Send", "Draft", "Pay rent", "Book dentist"]);
  });

  it("shows an old one-line focus in the first slot", () => {
    expect(slotsOf({ nextFocus: "Sleep" })).toEqual(["Sleep", "", ""]);
    expect(slotsOf({ nextFocus: "x", priorities: ["", "b"] })).toEqual(["", "b", ""]);
  });
});

describe("writing and discarding", () => {
  it("writes only the keys given", () => {
    const s = writeReview(empty(), MONDAY, { nextFocus: "Sleep" });
    expect(s.weeklyReviews[MONDAY]).toEqual({ nextFocus: "Sleep" });
  });

  it("removes an entry this sitting made", () => {
    const s = writeReview(empty(), MONDAY, { highlight: "abc" });
    expect(discardWritten(s, MONDAY, undefined, { highlight: "abc" }).weeklyReviews).toEqual({});
  });

  it("restores what was there, and leaves what another device wrote since", () => {
    const before = { highlight: "Old", nextFocus: "Keep" };
    let s = writeReview({ ...empty(), weeklyReviews: { [MONDAY]: before } }, MONDAY, { highlight: "New", willChange: "Typed" });
    s = writeReview(s, MONDAY, { willChange: "From the phone", word: "Calm" });
    expect(discardWritten(s, MONDAY, before, { highlight: "New", willChange: "Typed" }).weeklyReviews[MONDAY]).toEqual({
      highlight: "Old", nextFocus: "Keep", willChange: "From the phone", word: "Calm",
    });
  });
});

describe("priorities as Monday's tasks", () => {
  const start = (): PlannerState => ({ ...empty(), tasks: [task("t1", "Pay rent")] });
  const three = ["Draft deck", " pay rent ", "Long run"];

  it("adds starred tasks for Monday, stars one already listed, and undoes exactly that", () => {
    const plan = priorityTasks(start(), NEXT, three);
    expect([plan.added, plan.starred]).toEqual([2, 1]);
    expect(plan.state.laterTasks.map((t) => [t.title, t.date, t.starred])).toEqual([["Draft deck", NEXT, true], ["Long run", NEXT, true]]);
    expect(plan.state.tasks).toEqual([task("t1", "Pay rent", { starred: true })]);
    // Something else happened before Undo: it stays
    const later = { ...plan.state, tasks: [...plan.state.tasks, task("t9", "Other")] };
    const back = plan.undo(later);
    expect(back.laterTasks).toEqual([]);
    expect(back.tasks).toEqual([task("t1", "Pay rent"), task("t9", "Other")]);
  });

  it("adds nothing twice, here or on another device", () => {
    const once = priorityTasks(start(), NEXT, three).state;
    const again = priorityTasks(once, NEXT, three);
    expect([again.added, again.starred]).toEqual([0, 0]);
    expect(again.state).toEqual(once);
    expect(priorityTasks(start(), NEXT, three).state).toEqual(once);
  });

  it("ignores blank and repeated slots", () => {
    expect(priorityTasks(empty(), NEXT, ["", "Read", "read"]).added).toBe(1);
    expect(priorityTasks(empty(), NEXT, ["", "  ", ""]).state).toEqual(empty());
  });

  it("lets a task it made follow new words, but not one renamed since", () => {
    const once = priorityTasks(empty(), NEXT, ["Drfat"]).state;
    const fixed = priorityTasks(once, NEXT, ["Draft"]);
    expect(fixed.state.laterTasks.map((t) => t.title)).toEqual(["Draft"]);
    expect(fixed.undo(fixed.state).laterTasks.map((t) => t.title)).toEqual(["Drfat"]);
    const mine = { ...once, laterTasks: once.laterTasks.map((t) => ({ ...t, title: "My own words" })) };
    expect(priorityTasks(mine, NEXT, ["Draft"]).state.laterTasks.map((t) => t.title)).toEqual(["My own words", "Draft"]);
  });

  it("remembers what it made in the review entry, so a later sitting can correct it", () => {
    const written = writeReview(empty(), MONDAY, { priorities: ["Drfat", "", ""] });
    const once = priorityTasks(written, NEXT, ["Drfat"]).state;
    expect(once.weeklyReviews[MONDAY].tasked).toEqual(["Drfat", "", ""]);
    // As after a reload: nothing but the planner itself
    const fixed = priorityTasks(JSON.parse(JSON.stringify(once)), NEXT, ["Draft"]);
    expect(fixed.state.laterTasks.map((t) => t.title)).toEqual(["Draft"]);
    expect(fixed.undo(fixed.state).weeklyReviews[MONDAY].tasked).toEqual(["Drfat", "", ""]);
    expect(priorityTasks(once, NEXT, ["Draft"]).undo(fixed.state).laterTasks.map((t) => t.title)).toEqual(["Drfat"]);
  });

  it("leaves a task that was given details and adds a new one, which it can then correct", () => {
    const once = priorityTasks(empty(), NEXT, ["Draft deck"]).state;
    for (const change of [{ note: "slides" }, { subtasks: [{ id: "s", text: "one", done: false }] }, { duration: "1h" }, { starred: false }]) {
      const edited = { ...once, laterTasks: once.laterTasks.map((t) => ({ ...t, ...change })) };
      const next = priorityTasks(edited, NEXT, ["Call mum"]).state;
      expect(next.laterTasks.map((t) => t.title)).toEqual(["Draft deck", "Call mum"]);
      expect(next.laterTasks[0]).toEqual(edited.laterTasks[0]);
      expect(priorityTasks(next, NEXT, ["Call Mum today"]).state.laterTasks.map((t) => t.title)).toEqual(["Draft deck", "Call Mum today"]);
    }
  });

  it("keeps a task ticked before Undo, and does not add it again", () => {
    const plan = priorityTasks(empty(), NEXT, ["Read"]);
    const monday = rollTo(plan.state, NEXT);
    const ticked = { ...monday, tasks: monday.tasks.map((t) => ({ ...t, done: true })) };
    expect(plan.undo(ticked).tasks).toHaveLength(1);
    expect(priorityTasks(ticked, "2026-12-28", ["Read"]).added).toBe(0);
    expect(plan.undo(monday).tasks).toEqual([]);
  });
});
