import { describe, expect, it } from "vitest";
import { blankRecord } from "../src/lib/day";
import { find, MAX_RESULTS } from "../src/lib/find";
import { createInitialState } from "../src/lib/seed";
import type { CalendarEvent, PlannerState, TaskItem } from "../src/lib/types";

const task = (id: string, title: string, date?: string): TaskItem => ({
  id, title, category: "Me", duration: "", done: false, starred: false, ...(date ? { date } : {}),
});
const event = (id: string, title: string, date: string, time?: string): CalendarEvent => ({
  id, title, date, category: "Me", tone: "violet", kind: "event", ...(time ? { time } : {}),
});

const state = (): PlannerState => ({
  ...createInitialState("2027-01-01"),
  tasks: [task("t1", "Book the gym slot")],
  laterTasks: [task("t2", "Gym shoes", "2027-01-09")],
  blocks: [{ id: "b1", title: "Gym", startMin: 1080, durationMin: 60, subtitle: "", tone: "green", category: "Health" }],
  calendarEvents: [event("e1", "Gym trial", "2027-01-02", "07:05"), event("e2", "Café Müller with gym friends", "2026-12-20")],
  days: { "2026-12-31": { ...blankRecord("2026-12-31"), tasks: [task("p1", "Paid gym fee")] } },
});

describe("find", () => {
  it("ranks today, then upcoming, then the most recent past", () => {
    expect(find(state(), "gym").map((r) => [r.id, r.kind, r.when, r.view])).toEqual([
      ["t1", "task", "Today", "today"],
      ["b1", "block", "Today · 18:00", "today"],
      ["e1", "event", "Tomorrow · 07:05", "calendar"],
      ["t2", "task", "Sat 9 Jan", "calendar"],
      ["p1", "task", "Yesterday", "calendar"],
      ["e2", "event", "Sun 20 Dec 2026", "calendar"],
    ]);
  });

  it("matches words in any order, without case or accents", () => {
    expect(find(state(), "  MULLER   cafe ").map((r) => r.id)).toEqual(["e2"]);
    expect(find(state(), "slot gym book").map((r) => r.id)).toEqual(["t1"]);
    expect(find(state(), "gym swim")).toEqual([]);
  });

  it("keeps the marks of other scripts", () => {
    const s = { ...state(), tasks: [task("h", "दूध लाना")] };
    expect(find(s, "दूध").map((r) => r.id)).toEqual(["h"]);
    expect(find(s, "दध")).toEqual([]);
  });

  it("shows a planned task once, no block for a task that is gone, and past blocks as done", () => {
    const block = (id: string) => ({ id, title: "Zebra", startMin: 600, durationMin: 30, subtitle: "", tone: "blue" as const, category: "Me" as const });
    const s = { ...state(), tasks: [task("x", "Zebra")], blocks: [block("plan-x"), block("plan-gone")], days: {} };
    expect(find(s, "zebra").map((r) => r.id)).toEqual(["x"]);
    const past = { ...blankRecord("2026-12-31"), tasks: [{ ...task("y", "Zebra"), done: true }], blocks: [block("plan-y")] };
    expect(find({ ...s, tasks: [], blocks: [], days: { "2026-12-31": past } }, "zebra").map((r) => r.id)).toEqual(["y"]);
  });

  it("returns nothing for an empty or one-letter query, and at most eight", () => {
    for (const q of ["", " ", "g", " g "]) expect(find(state(), q)).toEqual([]);
    const many = { ...state(), tasks: Array.from({ length: 20 }, (_, i) => task(`m${i}`, "gym")) };
    expect(find(many, "gym")).toHaveLength(MAX_RESULTS);
  });
});
