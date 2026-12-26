import { describe, expect, it } from "vitest";
import { nudgeCandidates, nudgeDue, pickNudge } from "../src/lib/nudges";
import { createInitialState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";

const TODAY = "2026-12-26";
const demo = () => createInitialState(TODAY);
/** Nothing to say: the base for testing one kind at a time. */
const quiet = (patch: Partial<PlannerState> = {}): PlannerState => ({
  ...demo(),
  blocks: [],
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

  it("waits 20 seconds, then 3 minutes", () => {
    expect(nudgeDue(19_000, 0, null)).toBe(false);
    expect(nudgeDue(20_000, 0, null)).toBe(true);
    expect(nudgeDue(199_000, 0, 20_000)).toBe(false);
    expect(nudgeDue(200_000, 0, 20_000)).toBe(true);
  });
});
