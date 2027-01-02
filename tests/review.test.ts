/* One test per data bug from the stage 1 review. */
import { describe, expect, it } from "vitest";
import { billDue } from "../src/components/views/billDue";
import { rollTo, toggleHabit } from "../src/lib/day";
import {
  backUpBeforeReset, BEFORE_RESET_KEY, CORRUPT_KEY, loadState, STORAGE_KEY, V2_KEY, validateState,
} from "../src/lib/persist";
import { createEmptyState, createInitialState, INITIAL_STATE } from "../src/lib/seed";

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}
const TODAY = "2026-12-26";
const dates = (s: ReturnType<typeof createInitialState>) => ({
  birthdays: s.birthdays.map(({ daysLeft, turns, dateLabel }) => ({ daysLeft, turns, dateLabel })),
  trips: s.trips.map((t) => t.daysAway),
  contacts: s.contacts.map((c) => c.daysSince),
  plants: s.plants.map((p) => p.daysUntilWater),
  habits: s.habits.map((h) => h.streak),
  bills: s.bills.map((b) => b.paid),
});

describe("must fix 1: a corrected clock", () => {
  for (const wrong of ["2027-01-05", "2027-12-27", "2028-03-01", "2026-12-20"]) {
    it(`leaves every real date alone after ${wrong}`, () => {
      const s = createInitialState(TODAY);
      s.birthdays[0].gifts[0] = { ...s.birthdays[0].gifts[0], done: true };
      s.bills[0] = { ...s.bills[0], paid: true, paidMonth: "2026-12" };
      s.gratitude = ["sun", "", ""];
      s.gratitudeStreak = 4;
      delete s.gratitudeRun;
      const back = rollTo(rollTo(s, wrong), TODAY);
      expect(dates(back)).toEqual(dates(s));
      expect(back.birthdays[0].gifts[0].done).toBe(true);
      expect(back.gratitudeStreak).toBe(4);
    });
  }

  it("does not apply a gap twice", () => {
    const s = createInitialState(TODAY);
    const there = rollTo(rollTo(rollTo(s, "2027-01-05"), TODAY), "2027-01-05");
    expect(there.contacts[0].daysSince).toBe(19);
  });
});

describe("must fix 2: reset backups", () => {
  const mine = () => ({ ...createInitialState(TODAY), xp: 99 });

  it("a second reset keeps the first backup", () => {
    const store = memory();
    expect(backUpBeforeReset(store, mine())).toBe(true);
    // The state after that reset is the demo, even some days later
    expect(backUpBeforeReset(store, rollTo(createInitialState(TODAY), "2026-12-30"))).toBe(true);
    expect([...store.data.keys()]).toEqual([BEFORE_RESET_KEY]);
    expect(JSON.parse(store.data.get(BEFORE_RESET_KEY)!).xp).toBe(99);
  });

  it("a later real state is kept beside it", () => {
    const store = memory();
    backUpBeforeReset(store, mine());
    backUpBeforeReset(store, { ...mine(), xp: 50 });
    const saved = [...store.data.values()].map((v) => JSON.parse(v).xp);
    expect(saved).toEqual([99, 50]);
  });
});

describe("should fix 1 and 2: the corrupt copy", () => {
  it("is not overwritten by later damage, which is reported", () => {
    const store = memory({ [STORAGE_KEY]: "{oops" });
    loadState(store, TODAY);
    store.data.set(STORAGE_KEY, JSON.stringify({ ...createInitialState(TODAY), xp: "x" }));
    const r = loadState(store, TODAY);
    expect(r).toMatchObject({ problem: "repaired", canSave: true });
    expect(store.data.get(CORRUPT_KEY)).toBe("{oops");
    expect([...store.data.keys()].filter((k) => k.startsWith(CORRUPT_KEY))).toHaveLength(2);
  });

  it("treats a v3 value without a day as unreadable, so v2 is not hidden", () => {
    const old = JSON.stringify({ ...INITIAL_STATE, xp: 71 });
    for (const raw of ["{}", '{"schemaVersion":3}']) {
      const r = loadState(memory({ [STORAGE_KEY]: raw, [V2_KEY]: old }), TODAY);
      expect(r.problem).toBe("corrupt");
      expect(r.state.xp).toBe(71);
    }
  });
});

describe("should fix 3: sleep nobody entered", () => {
  it("is not recorded on a new day", () => {
    const second = rollTo(createInitialState(TODAY), "2026-12-27");
    expect(second.days[TODAY].sleepBedMin).not.toBeNull();
    const third = rollTo(second, "2026-12-28");
    expect(third.days["2026-12-27"]).toMatchObject({ sleepBedMin: null, sleepWakeMin: null });
    expect(third.sleepBedMin).toBe(second.sleepBedMin);
  });
});

describe("should fix 4: overdue bills", () => {
  const rent = { dueDay: 1, paid: false, since: "2026-12-26" };
  it("shows days overdue until paid", () => {
    expect(billDue(rent, "2027-01-03")).toMatchObject({ days: -2, label: "Overdue by 2 days" });
    expect(billDue({ ...rent, paid: true }, "2027-01-03").days).toBe(29);
  });
  it("ignores due days from before the bill was tracked", () => {
    expect(billDue(rent, "2026-12-26").label).toBe("Due in 6 days");
  });
});

describe("should fix 5 and 7", () => {
  it("keeps the Sunday sleep star on the anchor date", () => {
    expect(INITIAL_STATE.days["2026-12-20"]).toMatchObject({ sleepBedMin: 21, sleepWakeMin: 405 });
  });

  it("wraps the flashcard index and refuses an empty family", () => {
    const { state } = validateState(
      { ...INITIAL_STATE, flashcardIndex: 99, family: [] },
      createEmptyState(TODAY),
    );
    expect(state.flashcardIndex).toBe(3);
    expect(state.family.length).toBeGreaterThan(0);
  });
});

describe("minor: ticking yesterday after a missed rollover", () => {
  it("carries the old run on", () => {
    // Last open on Friday without ticking, next open on Saturday
    const missed = rollTo(createInitialState("2026-12-25"), "2026-12-26");
    expect(missed.habits[0].streak).toBe(0);
    expect(toggleHabit(missed, "h1", 4).habits[0].streak).toBe(13);
  });
});

describe("rupees in saved planners", () => {
  const saved = () => {
    const s = structuredClone(createInitialState(TODAY));
    s.goals[2].milestones[0].text = "First $1,000";
    s.calendarEvents[0].title = "Rent · $1250";
    s.tasks[0].title = "Pay $50 to Sam";
    s.calendarEvents.push(
      { id: "u1", date: TODAY, title: "Pay $50 to Sam", category: "Money", tone: "sun", kind: "event" },
      { id: "u2", date: TODAY, title: "Loan · $50", category: "Money", tone: "sun", kind: "bill" },
    );
    s.goals[0].milestones[0].text = "Save $1,000 for shoes";
    return s;
  };

  it("converts only demo text, safely twice, for v2 and v3", () => {
    for (const store of [
      memory({ [STORAGE_KEY]: JSON.stringify(saved()) }),
      memory({ [V2_KEY]: JSON.stringify(saved()) }),
    ]) {
      const once = loadState(store, TODAY).state;
      const twice = loadState(memory({ [STORAGE_KEY]: JSON.stringify(once) }), TODAY).state;
      for (const state of [once, twice]) {
        expect(state.goals[2].milestones[0].text).toBe("First ₹1,000");
        expect(state.goals[0].milestones[0].text).toBe("Save $1,000 for shoes");
        expect(state.tasks[0].title).toBe("Pay $50 to Sam");
        expect(state.calendarEvents.find((e) => e.id === "ce1")?.title).toMatch(/^Rent · ₹1,?250$/);
        expect(state.calendarEvents.find((e) => e.id === "u1")?.title).toBe("Pay $50 to Sam");
        expect(state.calendarEvents.find((e) => e.id === "u2")?.title).toBe("Loan · $50");
      }
    }
  });

  it("leaves no dollar sign in the demo", () => {
    expect(JSON.stringify(INITIAL_STATE)).not.toContain("$");
  });
});
