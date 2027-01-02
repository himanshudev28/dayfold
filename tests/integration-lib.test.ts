import { describe, expect, it } from "vitest";
import { addTask } from "../src/lib/add";
import { applyCapture, undoCapture } from "../src/lib/capture";
import { toKey } from "../src/lib/dates";
import { daySheet } from "../src/lib/daySheet";
import { rollTo, settle, tickTask } from "../src/lib/day";
import { extrasOf, setPref } from "../src/lib/planner-docs";
import { nudgeCandidates } from "../src/lib/nudges";
import { planReminders } from "../src/lib/push/reminders";
import { receipt } from "../src/lib/quickAdd";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import { selfLook } from "../src/lib/selfLook";
import { focusByTaskOn } from "../src/lib/today/focus";
import type { PlannerState } from "../src/lib/types";

const TODAY = "2026-12-28";

describe("a finished focus timer with a task on it", () => {
  const end = new Date(2026, 11, 28, 12, 0);
  const running = (taskId: string | null): PlannerState => {
    const s = addTask(createEmptyState(TODAY), { id: "t1", title: "Draft deck" });
    return { ...s, focusTimer: { ...s.focusTimer, mode: 25, endsAt: end.getTime(), taskId } };
  };

  it("credits the task once, on the day it ended", () => {
    const done = settle(running("t1"), end, toKey);
    expect(done.focusMinutesToday).toBe(25);
    expect(extrasOf(done).focusByTask).toEqual({ [TODAY]: { t1: 25 } });
    expect(extrasOf(settle(done, end, toKey)).focusByTask).toEqual({ [TODAY]: { t1: 25 } });

    const nextDay = settle(running("t1"), new Date(2026, 11, 29, 9, 0), toKey);
    expect(extrasOf(nextDay).focusByTask).toEqual({ [TODAY]: { t1: 25 } });
  });

  it("credits a task ticked done before midnight when the timer ends after it", () => {
    const end = new Date(2026, 11, 29, 0, 15);
    const s = tickTask(addTask(createEmptyState(TODAY), { id: "t1", title: "Draft deck" }), "t1");
    const state = { ...s, focusTimer: { ...s.focusTimer, mode: 25 as const, endsAt: end.getTime(), taskId: "t1" } };
    // Closed over midnight, and left open so that the day rolled over first
    for (const from of [state, settle(state, new Date(2026, 11, 29, 0, 1), toKey)]) {
      const done = settle(from, end, toKey);
      expect(extrasOf(done).focusByTask).toEqual({ "2026-12-29": { t1: 25 } });
      expect(focusByTaskOn(done, "2026-12-29")).toEqual([{ id: "t1", title: "Draft deck", minutes: 25 }]);
    }
  });

  it("writes nothing for no task or a task that has gone", () => {
    for (const id of [null, "gone"]) {
      const done = settle(running(id), end, toKey);
      expect(done.focusMinutesToday).toBe(25);
      expect(done.extras).toBeUndefined();
    }
  });
});

it("a task added for today is dated, so a look back shows it was left undone", () => {
  const added = addTask(createEmptyState(TODAY), { id: "t1", title: "Draft deck" });
  expect(added.tasks[0].date).toBe(TODAY);
  expect(daySheet(rollTo(added, "2026-12-29"), TODAY)!.tasksNotDone.map((t) => t.id)).toEqual(["t1"]);
});

describe("a name or picture chosen in Settings", () => {
  const member = { name: "Maya", avatar: "/family/you.webp", edited: true };
  const account = { name: "Asha Rao", photo: "https://photo" };

  it("wins over Google's and the stored ones", () => {
    expect(selfLook(member, account, { name: "Ash", photo: "data:mine" })).toEqual({ name: "Ash", avatar: "data:mine" });
    expect(selfLook(member, null, { name: "Ash" })).toEqual({ name: "Ash", avatar: "/family/you.webp" });
  });
  it("an empty picture shows the initial", () => {
    expect(selfLook(member, account, { photo: "" }).avatar).toBe("");
  });
  it("with nothing chosen is as before", () => {
    expect(selfLook(member, account)).toEqual({ name: "Maya", avatar: "https://photo" });
  });
});

describe("a hidden page raises no pop-up or reminder", () => {
  const demo = createInitialState(TODAY);
  const busy: PlannerState = {
    ...demo,
    waterGlasses: 0,
    waterLastTime: "",
    plants: demo.plants.map((p) => ({ ...p, daysUntilWater: 0 })),
    bills: demo.bills.map((b) => ({ ...b, dueDay: 29, paid: false })),
    birthdays: demo.birthdays.map((b) => ({ ...b, daysLeft: 1 })),
  };
  const hidden = setPref(busy, "hiddenPages", ["health", "family", "money"]);
  const GONE = ["water", "plant", "bill", "birthday"];
  const now = Date.parse(`${TODAY}T08:30:00+05:30`);

  it.each([
    ["pop-ups", (s: PlannerState) => nudgeCandidates(s, TODAY, 12 * 60).map((n) => n.kind)],
    ["phone reminders", (s: PlannerState) => planReminders(s, now, undefined, "Asia/Kolkata").map((r) => r.kind)],
  ])("%s", (_, kinds) => {
    const shown = new Set<string>(kinds(busy));
    const left = new Set<string>(kinds(hidden));
    expect(GONE.filter((k) => shown.has(k))).toEqual(GONE);
    expect([...left].sort()).toEqual([...shown].filter((k) => !GONE.includes(k)).sort());
  });
});

it("a Habit line becomes a habit that Undo removes", () => {
  const empty = createEmptyState(TODAY);
  const read = { kind: "habit" as const, name: "Meditate" };
  expect(receipt(read, TODAY)).toEqual({ text: "Meditate is on your habits.", open: "today" });
  const { state, undo } = applyCapture(empty, [{ text: "Meditate", read, chip: null, message: null }], { newId: () => "h1", at: "09:00" });
  expect(state.habits.map((h) => h.name)).toEqual(["Meditate"]);
  expect(undoCapture(state, undo).habits).toEqual([]);
});
