import { describe, expect, it } from "vitest";
import { setPref, extrasOf } from "../src/lib/planner-docs";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import { cardShown, shownTiles } from "../src/lib/today/cards";
import { creditTaskFocus, focusByTaskOn } from "../src/lib/today/focus";
import { COMMON_HABITS, addCommonHabits, addHabit, editHabit, removeHabit, restoreHabit } from "../src/lib/today/habits";
import { addStep, removeStep, restoreStep, setTaskNote } from "../src/lib/today/tasks";
import type { PlannerState } from "../src/lib/types";

const DAY = "2027-01-06"; // a Wednesday
const empty = (): PlannerState => ({ ...createEmptyState(DAY), habits: [] });
const draft = { name: " Stretch ", target: " 10 min ", icon: "move", tone: "pink" } as const;
const task = { id: "t1", title: "Write", category: "Work", duration: "30m", done: false, starred: false };

describe("habits", () => {
  it("adds one with a clean name and no history, once per id", () => {
    const one = addHabit(empty(), "a", draft);
    expect(one.habits).toEqual([
      { id: "a", name: "Stretch", target: "10 min", icon: "move", tone: "pink", streak: 0, days: Array(7).fill(false), doneToday: false, isNew: true },
    ]);
    expect(addHabit(one, "a", draft)).toBe(one);
    const none = empty();
    expect(addHabit(none, "b", { ...draft, name: "   " })).toBe(none);
  });

  it("takes the six common ones, and only those missing the second time", () => {
    const six = addCommonHabits(empty());
    expect(six.habits.map((h) => h.id)).toEqual(COMMON_HABITS.map((h) => h.id));
    expect(six.habits).toHaveLength(6);
    expect(addCommonHabits(six)).toBe(six);
  });

  it("changes name, goal, icon and colour and keeps ticks and streak", () => {
    const start = createInitialState(DAY);
    const before = start.habits[0];
    const next = editHabit(start, before.id, { name: "Drink", target: "", icon: "sleep", tone: "sun" });
    expect(next.habits[0]).toEqual({ ...before, name: "Drink", target: "", icon: "sleep", tone: "sun" });
    expect(editHabit(start, before.id, { ...before, name: " " })).toBe(start);
    expect(editHabit(start, "gone", draft)).toBe(start);
  });

  it("deletes, and Undo puts it back where it was without touching what came since", () => {
    const start = createInitialState(DAY);
    const result = removeHabit(start, start.habits[1].id)!;
    expect(result.state.habits).toHaveLength(start.habits.length - 1);
    const later = addHabit(result.state, "new", draft);
    const back = restoreHabit(later, result.removed);
    expect(back.habits[1]).toEqual(start.habits[1]);
    expect(back.habits.at(-1)?.id).toBe("new");
    expect(restoreHabit(back, result.removed)).toBe(back);
    expect(removeHabit(start, "gone")).toBeNull();
  });

  it("an Undo after midnight drops today's tick, and in a new week all ticks", () => {
    const start = createInitialState(DAY);
    const id = start.habits[0].id;
    const ticked = { ...start, habits: start.habits.map((h) => ({ ...h, doneToday: true, days: Array(7).fill(true) })) };
    const result = removeHabit(ticked, id)!;
    const next = restoreHabit({ ...result.state, currentDate: "2027-01-07" }, result.removed).habits[0];
    expect([next.doneToday, next.days[0]]).toEqual([false, true]);
    const monday = restoreHabit({ ...result.state, currentDate: "2027-01-11" }, result.removed).habits[0];
    expect(monday.days).toEqual(Array(7).fill(false));
  });
});

describe("a task's note and steps", () => {
  const base = (): PlannerState => ({ ...empty(), tasks: [task], laterTasks: [{ ...task, id: "t2", date: "2027-01-09" }] });

  it("keeps a note as typed, and drops the field when emptied", () => {
    const noted = setTaskNote(base(), "t1", "call first ");
    expect(noted.tasks[0].note).toBe("call first ");
    expect(setTaskNote(noted, "t1", "call first ")).toBe(noted);
    expect("note" in setTaskNote(noted, "t1", "").tasks[0]).toBe(false);
    expect(setTaskNote(base(), "t2", "x").laterTasks[0].note).toBe("x");
    const same = base();
    expect(setTaskNote(same, "gone", "x")).toBe(same);
  });

  it("adds, removes and restores steps", () => {
    let s = addStep(base(), "t1", "s1", " one ");
    s = addStep(s, "t1", "s2", "two");
    expect(s.tasks[0].subtasks).toEqual([{ id: "s1", text: "one", done: false }, { id: "s2", text: "two", done: false }]);
    expect(addStep(s, "t1", "s1", "again")).toBe(s);
    expect(addStep(s, "t1", "s3", "  ")).toBe(s);
    const gone = removeStep(s, "t1", "s1")!;
    expect(gone.state.tasks[0].subtasks?.map((x) => x.id)).toEqual(["s2"]);
    expect(restoreStep(gone.state, gone.removed).tasks[0].subtasks).toEqual(s.tasks[0].subtasks);
    expect(restoreStep(s, gone.removed)).toBe(s);
    const last = removeStep(gone.state, "t1", "s2")!;
    expect("subtasks" in last.state.tasks[0]).toBe(false);
    expect(removeStep(s, "t1", "nope")).toBeNull();
  });
});

describe("focus by task", () => {
  const base = (): PlannerState => ({ ...empty(), tasks: [task, { ...task, id: "t2", title: "Read" }] });

  it("adds up a day's minutes per task, most first", () => {
    let s = creditTaskFocus(base(), DAY, "t1", 25);
    s = creditTaskFocus(s, DAY, "t2", 50);
    s = creditTaskFocus(s, DAY, "t1", 50);
    expect(extrasOf(s).focusByTask).toEqual({ [DAY]: { t1: 75, t2: 50 } });
    expect(focusByTaskOn(s, DAY)).toEqual([{ id: "t1", title: "Write", minutes: 75 }, { id: "t2", title: "Read", minutes: 50 }]);
    expect(focusByTaskOn({ ...s, tasks: [] }, DAY)[0].title).toBe("A removed task");
  });

  it("writes nothing for no task, a task that is gone, no minutes or a bad date", () => {
    const s = base();
    for (const next of [
      creditTaskFocus(s, DAY, null, 25), creditTaskFocus(s, DAY, "gone", 25),
      creditTaskFocus(s, DAY, "t1", 0), creditTaskFocus(s, "soon", "t1", 25),
    ]) expect(next).toBe(s);
  });
});

describe("what Today shows", () => {
  it("shows everything until something is chosen", () => {
    const s = empty();
    expect(cardShown(s, "habits")).toBe(true);
    expect(shownTiles(s)).toEqual(["water", "steps", "reading", "money", "coming"]);
  });

  it("follows hidden cards, chosen tiles and hidden pages", () => {
    let s = setPref(empty(), "hiddenCards", ["habits"]);
    expect([cardShown(s, "habits"), cardShown(s, "mood")]).toEqual([false, true]);
    s = setPref(s, "tiles", ["coming", "water", "money"]);
    expect(shownTiles(s)).toEqual(["water", "money", "coming"]);
    expect(shownTiles(setPref(s, "hiddenPages", ["health"]))).toEqual(["money", "coming"]);
    expect(shownTiles(setPref(s, "tiles", []))).toEqual([]);
  });
});
