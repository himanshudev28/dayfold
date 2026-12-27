import { describe, expect, it } from "vitest";
import { rollTo, saveGratitudeFor, toggleHabit } from "../src/lib/day";
import { diffDocs, mergeDocs, applyChanges, type Docs } from "../src/lib/cloud/merge";
import { fromDocs, isUntouchedDemo, toDocs } from "../src/lib/cloud/shape";
import { validateState } from "../src/lib/persist";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";

const TODAY = "2026-12-26";
const same = (a: Docs, b: Docs) => expect(diffDocs(a, b)).toEqual([]);

/** A state with something in most places. */
function busy(): PlannerState {
  let s = createInitialState(TODAY);
  s = toggleHabit(s, "h1", 5);
  s = toggleHabit(s, "h2", 4);
  s = saveGratitudeFor(s, ["tea", "", ""]);
  return {
    ...s,
    todayMood: 4,
    waterLastTime: "10:00",
    bills: s.bills.map((b, i) => (i < 2 ? { ...b, paid: true } : b)),
    birthdays: s.birthdays.map((b) => ({ ...b, gifts: b.gifts.map((g) => ({ ...g, done: true })) })),
    weeklyReviews: { "2026-12-21": { highlight: "a", nextFocus: "b" } },
  };
}
const states = {
  seed: () => createInitialState(TODAY),
  busy,
  empty: () => createEmptyState(TODAY),
  rolled: () => rollTo(busy(), "2027-01-07"),
};

describe("shape round trip", () => {
  for (const [name, make] of Object.entries(states)) {
    it(`${name}: a fresh device gets the same planner`, () => {
      const s = make();
      const docs = toDocs(s);
      const other = fromDocs(docs, createEmptyState(s.currentDate));
      same(docs, toDocs(other));
      // And nothing the screens read was lost
      for (const key of ["tasks", "blocks", "expenses", "contacts", "plants", "trips", "goals", "books",
        "journalEntries", "gardenFlowers", "exercises", "bills", "birthdays", "weekPlan"] as const) {
        if (key === "tasks") {
          expect(new Set(other.tasks)).toEqual(new Set(s.tasks));
        } else if (key === "bills") {
          expect(other.bills.map((b) => b.paid)).toEqual(s.bills.map((b) => b.paid));
        } else if (key === "birthdays") {
          expect(other.birthdays.map((b) => [b.daysLeft, b.turns, b.gifts.map((g) => g.done)])).toEqual(
            s.birthdays.map((b) => [b.daysLeft, b.turns, b.gifts.map((g) => g.done)]),
          );
        } else {
          expect(other[key], key).toEqual(s[key]);
        }
      }
      expect(other.habits.map((h) => [h.streak, h.days, h.doneToday])).toEqual(
        s.habits.map((h) => [h.streak, h.days, h.doneToday]),
      );
      expect(other.gratitudeStreak).toBe(s.gratitudeStreak);
      // Valid as stored data
      expect(validateState({ ...other }, createEmptyState(s.currentDate)).lost).toBe(0);
    });

    it(`${name}: onto itself it changes nothing on screen`, () => {
      const s = make();
      const again = fromDocs(toDocs(s), s);
      same(toDocs(s), toDocs(again));
      expect(again.tasks).toEqual(s.tasks);
      expect(again.days).toEqual(s.days);
    });
  }

  it("has no counters, device settings or undefined values", () => {
    // Field names only: the words also turn up in journal text
    const text = JSON.stringify(toDocs(busy())).match(/"[\w-]+":/g)!.join(" ");
    for (const word of ["daysSince", "daysUntilWater", "daysAway", "daysLeft", '"paid":', '"weather":', '"theme":', '"scene":', "focusTimer", "selectedGoalId", "flashcardIndex", "currentDate", "doneToday"]) {
      expect(text).not.toContain(word);
    }
  });
});

describe("midnight invariant", () => {
  const targets = ["2026-12-27", "2026-12-28", "2027-01-02", "2027-02-10", "2028-01-15", "2026-12-20"];
  for (const [name, make] of Object.entries({ seed: states.seed, busy, empty: states.empty })) {
    for (const to of targets) {
      it(`${name} to ${to} adds nothing`, () => {
        const s = make();
        expect(diffDocs(toDocs(s), toDocs(rollTo(s, to)))).toEqual([]);
      });
    }
  }
});

describe("untouched demo", () => {
  it("stays so across days, and any edit ends it", () => {
    let s = createInitialState(TODAY);
    expect(isUntouchedDemo(s)).toBe(true);
    for (const d of ["2026-12-27", "2027-01-04", "2027-03-01"]) {
      s = rollTo(s, d);
      expect(isUntouchedDemo(s)).toBe(true);
    }
    expect(isUntouchedDemo({ ...s, theme: "dark" })).toBe(true);
    expect(isUntouchedDemo({ ...s, steps: 1 })).toBe(false);
    expect(isUntouchedDemo(createEmptyState(TODAY))).toBe(false);
  });
});

describe("merge", () => {
  const base = toDocs(createInitialState(TODAY));
  /** Two devices edit from the same base; returns what each ends with after syncing. */
  function both(a: (s: PlannerState) => PlannerState, b: (s: PlannerState) => PlannerState) {
    const start = createInitialState(TODAY);
    const run = (first: PlannerState, second: PlannerState) => {
      // first pushes, then second pulls, merges and pushes
      let server = applyChanges(base, diffDocs(base, toDocs(first)));
      const merged = mergeDocs(base, toDocs(second), server);
      server = applyChanges(server, diffDocs(server, merged));
      return fromDocs(server, start);
    };
    const x = a(structuredClone(start));
    const y = b(structuredClone(start));
    return { ab: run(x, y), ba: run(y, x) };
  }
  const task = (s: PlannerState, id: string) => s.tasks.find((t) => t.id === id);
  const retitle = (id: string, title: string) => (s: PlannerState) => ({
    ...s,
    tasks: s.tasks.map((t) => (t.id === id ? { ...t, title } : t)),
  });
  const remove = (id: string) => (s: PlannerState) => ({ ...s, tasks: s.tasks.filter((t) => t.id !== id) });
  const add = (id: string) => (s: PlannerState) => ({
    ...s,
    tasks: [...s.tasks, { id, title: id, category: "Me", duration: "5m", done: false, starred: false }],
  });

  it("edits to different items both survive", () => {
    const { ab, ba } = both(retitle("t1", "A"), retitle("t3", "B"));
    for (const s of [ab, ba]) expect([task(s, "t1")?.title, task(s, "t3")?.title]).toEqual(["A", "B"]);
  });

  it("different fields of one item both survive", () => {
    const star = (s: PlannerState) => ({
      ...s,
      tasks: s.tasks.map((t) => (t.id === "t4" ? { ...t, starred: true } : t)),
    });
    const { ab, ba } = both(retitle("t4", "A"), star);
    for (const s of [ab, ba]) expect(task(s, "t4")).toMatchObject({ title: "A", starred: true });
  });

  it("the same field: the one syncing last wins", () => {
    const { ab, ba } = both(retitle("t1", "A"), retitle("t1", "B"));
    expect([task(ab, "t1")?.title, task(ba, "t1")?.title]).toEqual(["B", "A"]);
  });

  it("a delete wins over an edit made elsewhere, whoever syncs first", () => {
    const { ab, ba } = both(remove("t1"), retitle("t1", "edited"));
    for (const s of [ab, ba]) expect(task(s, "t1")).toBeUndefined();
    const paid = (s: PlannerState) => ({ ...s, bills: s.bills.map((b) => ({ ...b, amount: b.amount + 1 })) });
    const noBill = (s: PlannerState) => ({ ...s, bills: s.bills.filter((b) => b.id !== "bl1") });
    const bills = both(noBill, paid);
    for (const s of [bills.ab, bills.ba]) {
      expect(s.bills.some((b) => b.id === "bl1")).toBe(false);
      expect(s.bills).toHaveLength(createInitialState(TODAY).bills.length - 1);
    }
  });

  it("additions on both sides are all kept", () => {
    const { ab, ba } = both(add("x"), add("y"));
    for (const s of [ab, ba]) expect([task(s, "x"), task(s, "y")].every(Boolean)).toBe(true);
  });

  it("a delete and an unrelated add both apply", () => {
    const { ab, ba } = both(remove("t5"), add("y"));
    for (const s of [ab, ba]) {
      expect(task(s, "t5")).toBeUndefined();
      expect(task(s, "y")).toBeTruthy();
    }
  });

  it("a reorder survives an addition made elsewhere", () => {
    const reorder = (s: PlannerState) => ({ ...s, bookQueueIds: [...s.bookQueueIds].reverse() });
    const queue = (s: PlannerState) => ({ ...s, bookQueueIds: [...s.bookQueueIds, "bk2"] });
    const { ab, ba } = both(reorder, queue);
    for (const s of [ab, ba]) expect(s.bookQueueIds).toEqual(["bk11", "bk13", "bk5", "bk8", "bk6", "bk2"]);
  });

  it("removing the only item does not drop one added elsewhere", () => {
    const one = { id: "n9", time: "10:00", text: "a" };
    const start = { days: toDocs({ ...createEmptyState(TODAY), notes: [one] }) };
    const gone = toDocs(createEmptyState(TODAY));
    const added = toDocs({ ...createEmptyState(TODAY), notes: [one, { ...one, id: "n10" }] });
    const merged = mergeDocs(start.days, gone, { [`days/${TODAY}`]: added[`days/${TODAY}`] });
    expect(fromDocs(merged, createEmptyState(TODAY)).notes.map((n) => n.id)).toEqual(["n10"]);
  });

  it("ticks on two milestones of one goal are both kept", () => {
    const tick = (id: string) => (s: PlannerState) => ({
      ...s,
      goals: s.goals.map((g) => ({
        ...g,
        milestones: g.milestones.map((m) => (m.id === id ? { ...m, done: true } : m)),
      })),
    });
    const { ab } = both(tick("m4"), tick("m5"));
    expect(ab.goals[0].milestones.map((m) => m.done)).toEqual([true, true, true, true, true]);
  });

  it("a task ticked on one device and renamed on the other keeps both", () => {
    const done = (s: PlannerState) => ({
      ...s,
      tasks: s.tasks.map((t) => (t.id === "t1" ? { ...t, done: true } : t)),
    });
    const { ab, ba } = both(done, retitle("t1", "new name"));
    for (const s of [ab, ba]) {
      expect(s.tasks.filter((t) => t.id === "t1")).toMatchObject([{ title: "new name", done: true }]);
    }
  });
});

describe("tasks dated later", () => {
  const later = (id: string, date: string) => ({
    id, title: id, category: "Work", duration: "15m", done: false, starred: false, date,
  });
  const start = (): PlannerState => ({
    ...createInitialState(TODAY),
    laterTasks: [later("a", "2026-12-28"), later("b", "2027-01-04")],
  });

  it("join today's list on their date, and leave it if the clock is put back", () => {
    const s = start();
    expect(s.tasks.some((t) => t.id === "a")).toBe(false);
    const day = rollTo(s, "2026-12-28");
    expect(day.tasks.some((t) => t.id === "a")).toBe(true);
    expect(day.laterTasks.map((t) => t.id)).toEqual(["b"]);
    const back = rollTo(day, TODAY);
    expect(back.tasks.some((t) => t.id === "a")).toBe(false);
    expect(back.laterTasks.map((t) => t.id)).toEqual(["a", "b"]);
  });

  it("round-trip through the cloud and add nothing at midnight", () => {
    const s = start();
    const other = fromDocs(toDocs(s), createEmptyState(TODAY));
    expect(other.laterTasks).toEqual(s.laterTasks);
    expect(other.tasks).toHaveLength(s.tasks.length);
    for (const to of ["2026-12-27", "2026-12-28", "2027-01-09"]) {
      expect(diffDocs(toDocs(s), toDocs(rollTo(s, to)))).toEqual([]);
    }
  });
});
