import { describe, expect, it } from "vitest";
import { allows, DEFAULT_PREFS, type NotifyPrefs } from "../src/lib/notify";
import { notAgain, nudgeCandidates, nudgeDue, pickNudge, type NudgeKind } from "../src/lib/nudges";
import { createInitialState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";

const TODAY = "2026-12-26";
const demo = () => createInitialState(TODAY);
/** Nothing to say: the base for testing one kind at a time. */
const quiet = (patch: Partial<PlannerState> = {}): PlannerState => ({
  ...demo(),
  blocks: [],
  tasks: [],
  plants: [],
  bills: [],
  birthdays: [],
  habits: [],
  waterGlasses: 8,
  waterGoal: 8,
  focusSessionsDone: 4,
  focusSessionsTotal: 4,
  ...patch,
});
const kinds = (s: PlannerState, now = 12 * 60) => nudgeCandidates(s, TODAY, now).map((n) => n.kind);

describe("nudges", () => {
  it("says nothing when nothing is true", () => {
    expect(kinds(quiet())).toEqual([]);
    expect(pickNudge(quiet(), TODAY, 12 * 60, null)).toBeNull();
  });

  it("is silent at night and during a focus session", () => {
    expect(kinds(demo(), 23 * 60)).toEqual([]);
    expect(kinds(demo(), 7 * 60)).toEqual([]);
    expect(kinds({ ...demo(), focusTimer: { ...demo().focusTimer, endsAt: 1 } })).toEqual([]);
  });

  it("reports the last glass", () => {
    const s = quiet({ waterGlasses: 3, waterLastTime: "10:20" });
    expect(nudgeCandidates(s, TODAY, 12 * 60)[0].body).toBe("Last one was 1h 40m ago · 3/8 today");
    expect(kinds(s, 11 * 60)).toEqual([]);
    expect(nudgeCandidates(quiet({ waterGlasses: 0, waterLastTime: "" }), TODAY, 600)[0].body).toBe(
      "No water logged yet today",
    );
  });

  it("names the most overdue plant", () => {
    const plant = demo().plants[0];
    const s = quiet({
      plants: [
        { ...plant, id: "a", name: "Monty", daysUntilWater: 0 },
        { ...plant, id: "b", name: "Fern", daysUntilWater: -2 },
      ],
    });
    expect(nudgeCandidates(s, TODAY, 600)[0]).toMatchObject({ title: "Fern is thirsty", body: "2 days overdue · 1 more waiting" });
  });

  it("shows the next block only within the hour", () => {
    const block = { ...demo().blocks[0], id: "x", title: "Review", startMin: 13 * 60, done: false };
    expect(nudgeCandidates(quiet({ blocks: [block] }), TODAY, 12 * 60 + 35)[0].title).toBe("Review in 25m");
    expect(kinds(quiet({ blocks: [block] }), 11 * 60)).toEqual([]);
    expect(kinds(quiet({ blocks: [{ ...block, done: true }] }), 12 * 60 + 35)).toEqual([]);
  });

  it("shows bills due soon in rupees, unpaid only", () => {
    const bill = { ...demo().bills[0], name: "Rent", amount: 125000, dueDay: 27, paid: false };
    expect(nudgeCandidates(quiet({ bills: [bill] }), TODAY, 600)[0]).toMatchObject({
      title: "Rent due tomorrow",
      body: "₹1,25,000 · mark it paid in Money",
    });
    expect(kinds(quiet({ bills: [{ ...bill, paid: true }] }))).toEqual([]);
    expect(kinds(quiet({ bills: [{ ...bill, dueDay: 15 }] }))).toEqual([]);
  });

  it("finds a bill on the 31st in a short month", () => {
    const bill = { ...demo().bills[0], dueDay: 31, paid: false };
    expect(nudgeCandidates(quiet({ bills: [bill] }), "2027-02-27", 600)[0].title).toContain("due tomorrow");
  });

  it("mentions habits only in the evening and a birthday within a week", () => {
    const habits = [{ ...demo().habits[0], name: "Read", days: Array(7).fill(false), doneToday: false }];
    expect(kinds(quiet({ habits }), 12 * 60)).toEqual([]);
    expect(kinds(quiet({ habits }), 19 * 60)).toEqual(["habit"]);
    const birthday = { ...demo().birthdays[0], daysLeft: 3 };
    expect(kinds(quiet({ birthdays: [birthday] }))).toEqual(["birthday"]);
    expect(kinds(quiet({ birthdays: [{ ...birthday, daysLeft: 8 }] }))).toEqual([]);
  });

  it("takes turns and never repeats straight away", () => {
    const s = demo();
    const seen: string[] = [];
    let last: string | null = null;
    for (let i = 0; i < 8; i++) {
      last = pickNudge(s, TODAY, 12 * 60, last)!.id;
      seen.push(last);
    }
    expect(seen.every((id, i) => id !== seen[i - 1])).toBe(true);
    expect(new Set(seen).size).toBe(nudgeCandidates(s, TODAY, 12 * 60).length);
    const one = quiet({ waterGlasses: 0 });
    expect(pickNudge(one, TODAY, 600, "water")).toBeNull();
  });

  it("names the to-dos still open today, from 10:00", () => {
    const task = { ...demo().tasks[0], done: false };
    const tasks = [
      { ...task, id: "a", title: "Call the bank" },
      { ...task, id: "b", title: "Post the letter", done: true },
      { ...task, id: "c", title: "Buy milk" },
    ];
    expect(nudgeCandidates(quiet({ tasks }), TODAY, 10 * 60)).toEqual([
      { id: "task", kind: "task", title: "2 to-dos left today", body: "Call the bank, Buy milk" },
    ]);
    expect(nudgeCandidates(quiet({ tasks: [task] }), TODAY, 600)[0].title).toBe("1 to-do left today");
    expect(kinds(quiet({ tasks }), 10 * 60 - 1)).toEqual([]);
    expect(kinds(quiet({ tasks: [{ ...task, done: true }] }))).toEqual([]);
    // Tasks for another day do not count
    expect(kinds(quiet({ laterTasks: [{ ...task, date: "2026-12-30" }] }))).toEqual([]);
  });

  it("puts to-dos after a birthday and before habits", () => {
    const s = quiet({
      tasks: [{ ...demo().tasks[0], done: false }],
      birthdays: [{ ...demo().birthdays[0], daysLeft: 3 }],
      habits: [{ ...demo().habits[0], days: Array(7).fill(false), doneToday: false }],
    });
    expect(kinds(s, 19 * 60)).toEqual(["birthday", "task", "habit"]);
  });

  describe("with some kinds switched off", () => {
    // Four to take turns: water, birthday, task, habit
    const s = quiet({
      waterGlasses: 0,
      waterLastTime: "",
      tasks: [{ ...demo().tasks[0], done: false }],
      birthdays: [{ ...demo().birthdays[0], id: "p", daysLeft: 3 }],
      habits: [{ ...demo().habits[0], days: Array(7).fill(false), doneToday: false }],
    });
    const site = (patch: Partial<NotifyPrefs["site"]>) => (kind: NudgeKind) =>
      allows({ ...DEFAULT_PREFS, site: { ...DEFAULT_PREFS.site, ...patch } }, "site", kind);
    const turns = (allowed: (kind: NudgeKind) => boolean, n: number, last: string | null = null) =>
      Array.from({ length: n }, () => {
        const next = pickNudge(s, TODAY, 19 * 60, last, allowed);
        last = next?.id ?? last;
        return next?.kind ?? null;
      });

    it("allows every kind by default", () => {
      expect(turns(site({}), 5)).toEqual(["water", "birthday", "task", "habit", "water"]);
      expect(pickNudge(s, TODAY, 19 * 60, null)!.kind).toBe("water");
    });

    it("skips one kind and keeps taking turns", () => {
      expect(turns(site({ off: ["water"] }), 4)).toEqual(["birthday", "task", "habit", "birthday"]);
      expect(turns(site({ off: ["birthday", "task"] }), 4)).toEqual(["water", "habit", "water", "habit"]);
    });

    it("carries on from the last one when its kind was just switched off", () => {
      expect(turns(site({ off: ["birthday"] }), 3, "birthday:p")).toEqual(["task", "habit", "water"]);
      expect(turns(site({ off: ["habit"] }), 1, "habit")).toEqual(["water"]);
    });

    it("does not repeat the only kind left on", () => {
      const only = site({ off: ["water", "birthday", "habit"] });
      expect(turns(only, 2)).toEqual(["task", null]);
    });

    it("shows the only kind left on again after an hour", () => {
      const hour = 60 * 60_000;
      expect(notAgain(hour - 1, 0, "task")).toBe("task");
      expect(notAgain(hour, 0, "task")).toBeNull();
      expect(notAgain(hour, null, null)).toBeNull();
      const only = site({ off: ["water", "birthday", "habit"] });
      expect(turns(only, 1, notAgain(hour, 0, "task"))).toEqual(["task"]);
    });

    it("shows nothing when every kind or the whole channel is off", () => {
      expect(turns(site({ off: ["water", "birthday", "task", "habit"] }), 1)).toEqual([null]);
      expect(turns(site({ on: false }), 1)).toEqual([null]);
      expect(turns(site({ on: false }), 1, "water")).toEqual([null]);
    });
  });

  it("waits 20 seconds, then 3 minutes", () => {
    expect(nudgeDue(19_000, 0, null)).toBe(false);
    expect(nudgeDue(20_000, 0, null)).toBe(true);
    expect(nudgeDue(199_000, 0, 20_000)).toBe(false);
    expect(nudgeDue(200_000, 0, 20_000)).toBe(true);
  });
});
