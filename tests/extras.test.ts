import { describe, expect, it } from "vitest";
import { diffDocs, merge3 } from "../src/lib/cloud/merge";
import {
  addFocusMinutes, addPages, mergeFocusByTask, mergePagesRead, readExtras, writeChoices, writeList,
} from "../src/lib/extras";

const DAY = "2027-01-01";
const EMPTY = {
  language: "", gymName: "", booksGoal: null, pagesGoal: null, pagesRead: {}, focusByTask: {},
  yoga: [], home: [], meals: [], cards: [],
};

describe("reading data/extras", () => {
  it("gives nothing for nothing and for rubbish", () => {
    for (const doc of [undefined, 1, [], { set: "x", lists: [] }, { lists: { yoga: 4, meals: { items: [] } } }]) {
      expect(readExtras(doc)).toEqual(EMPTY);
    }
  });

  it("drops each wrong value on its own", () => {
    const out = readExtras({
      set: { booksGoal: "12", pagesGoal: -3, language: 7, pagesRead: { [DAY]: 5, yesterday: 4, "2027-01-02": "x", "2027-01-03": 0 } },
      lists: {
        yoga: { items: { a: { name: "Tree", seconds: "40", reps: 5 }, b: { seconds: 3 }, c: 2 }, order: ["ghost", "a", 5] },
        focusByTask: { [DAY]: { t1: 25, t2: -1 }, later: { t1: 1 } },
      },
    });
    expect(out).toEqual({
      ...EMPTY, pagesRead: { [DAY]: 5 }, focusByTask: { [DAY]: { t1: 25 } }, yoga: [{ id: "a", name: "Tree", reps: 5 }],
    });
  });
});

describe("writing data/extras", () => {
  const later = {
    kept: 1,
    set: { mascot: "owl", pagesRead: { [DAY]: 5 } },
    lists: {
      recipes: { items: {}, order: [] },
      yoga: { items: { a: { id: "a", name: "Tree", seconds: 40, side: "left" }, x: { id: "x", kind: "video" } }, order: ["x", "a"] },
    },
  };

  it("keeps unknown keys, unknown fields of items and items it cannot read", () => {
    const out = writeList(later, "yoga", [{ id: "a", name: "Tree pose", reps: 3 }, { id: "b", name: "Bridge" }]);
    expect(out.kept).toBe(1);
    expect(out.set).toEqual(later.set);
    expect(out.lists.recipes).toEqual(later.lists.recipes);
    expect(out.lists.yoga).toEqual({
      // `seconds` was taken off in this edit
      items: { a: { id: "a", name: "Tree pose", reps: 3, side: "left" }, b: { id: "b", name: "Bridge" }, x: { id: "x", kind: "video" } },
      order: ["a", "b", "x"],
    });
    expect(readExtras(out).yoga.map((m) => m.id)).toEqual(["a", "b"]);
    expect(Object.keys((writeList(out, "yoga", []).lists.yoga as { items: object }).items)).toEqual(["x"]);
  });

  it("round-trips meals and cards", () => {
    const meals = [{ id: "m", name: "Rajma chawal", ingredients: ["Rajma", "Rice"] }];
    const cards = [{ id: "c", prompt: "p", hint: "", answer: "a" }];
    const out = readExtras(writeList(writeList({}, "meals", meals), "cards", cards));
    expect([out.meals, out.cards]).toEqual([meals, cards]);
  });

  it("sets and takes back names and goals", () => {
    const doc = writeChoices(later, { language: " Tamil ", booksGoal: 12, pagesGoal: 20.4, gymName: "Legs" });
    expect(readExtras(doc)).toMatchObject({ language: "Tamil", booksGoal: 12, pagesGoal: 20, gymName: "Legs" });
    expect(doc.set.mascot).toBe("owl");
    expect(writeChoices(doc, { language: "", booksGoal: 0, pagesGoal: null, gymName: " " }).set).toEqual(later.set);
  });

  it("adds and takes back pages and focus minutes, never below nothing", () => {
    let doc = addPages(later, DAY, 10);
    expect(readExtras(doc).pagesRead).toEqual({ [DAY]: 15 });
    doc = addPages(doc, DAY, -20);
    expect(doc.set.pagesRead).toEqual({});
    doc = addFocusMinutes(addFocusMinutes(doc, DAY, "t1", 25), DAY, "t1", 50);
    expect(readExtras(doc).focusByTask).toEqual({ [DAY]: { t1: 75 } });
    expect(addFocusMinutes(doc, DAY, "t1", -75).lists.focusByTask).toEqual({});
    expect(addPages(doc, "today", 5).set).toEqual(doc.set);
  });

  it("is a change only where something changed", () => {
    const next = addPages(later, DAY, 1);
    expect(diffDocs({ "data/extras": later }, { "data/extras": next })).toEqual([
      { doc: "data/extras", changes: [{ path: ["set", "pagesRead", DAY], value: 6 }] },
    ]);
  });
});

describe("merging additive totals", () => {
  const cases: [number | undefined, number | undefined, number | undefined][] = [
    [5, 8, 9], [undefined, 3, 4], [5, 5, 9], [5, 8, 5], [5, 10, 10], [10, 2, 3], [4, undefined, 6], [undefined, undefined, 2],
  ];

  it("gives what a day's steps give in cloud/merge.ts", () => {
    for (const [base, local, server] of cases) {
      const map = (n?: number) => (n === undefined ? {} : { [DAY]: n });
      const steps = merge3(base, local, server, "steps") as number | undefined;
      expect(mergePagesRead(map(base), map(local), map(server))?.[DAY], `${base} ${local} ${server}`).toBe(steps || undefined);
    }
  });

  it("keeps the days each device has", () => {
    expect(mergePagesRead(undefined, { "2027-01-01": 3 }, { "2027-01-02": 4 })).toEqual({ "2027-01-01": 3, "2027-01-02": 4 });
    expect(mergePagesRead({}, {}, {})).toBeUndefined();
  });

  it("adds focus minutes by task", () => {
    expect(
      mergeFocusByTask({ [DAY]: { t1: 25 } }, { [DAY]: { t1: 50, t2: 25 } }, { [DAY]: { t1: 75 }, "2027-01-02": { t1: 5 } }),
    ).toEqual({ [DAY]: { t1: 100, t2: 25 }, "2027-01-02": { t1: 5 } });
    expect(mergeFocusByTask(undefined, undefined, undefined)).toBeUndefined();
  });
});

describe("what the review found", () => {
  it("reads a move's weight back, and lets it be cleared", () => {
    for (const key of ["yoga", "home"] as const) {
      const doc = writeList({}, key, [{ id: "a", name: "Goblet squat", reps: 10, kg: 12 }]);
      expect(readExtras(doc)[key]).toEqual([{ id: "a", name: "Goblet squat", reps: 10, kg: 12 }]);
      expect(readExtras(writeList(doc, key, [{ id: "a", name: "Goblet squat", reps: 10 }]))[key][0].kg).toBeUndefined();
    }
  });

  it("does not store an item its reader would hide", () => {
    expect(writeList({}, "yoga", [{ id: "a", name: "" }]).lists.yoga).toEqual({ items: {}, order: [] });
    const doc = writeList({}, "yoga", [{ id: "a", name: "Tree pose" }]);
    const blanked = writeList(doc, "yoga", [{ id: "a", name: "" }]);
    expect(readExtras(blanked).yoga).toEqual([{ id: "a", name: "Tree pose" }]);
    expect(writeList(blanked, "yoga", []).lists.yoga).toEqual({ items: {}, order: [] });
    expect(writeList({}, "cards", [{ id: "c", prompt: "Hello", hint: "", answer: "" }]).lists.cards).toEqual({ items: {}, order: [] });
  });

  it("never cuts an emoji in half", () => {
    const long = "a".repeat(59) + "\u{1F600}b";
    const out = readExtras(writeChoices({}, { language: long, gymName: long }));
    expect(out.language).toBe("a".repeat(59) + "\u{1F600}");
    expect(out.gymName).toBe(out.language);
  });
});
