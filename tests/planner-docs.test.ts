import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addTask } from "../src/lib/add";
import { applyChanges, diffDocs, mergeDocs, type Docs } from "../src/lib/cloud/merge";
import { fromDocs, isUntouchedDemo, toDocs } from "../src/lib/cloud/shape";
import { PUSH_DELAY } from "../src/lib/cloud/sync";
import { loadState, saveState } from "../src/lib/persist";
import {
  addPagesRead, extrasOf, keepDocs, prefsOf, removePagesRead, setExtra, setList, setPref, shownCard,
} from "../src/lib/planner-docs";
import { DEFAULT_PREFS } from "../src/lib/prefs";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";
import { createCloud, memory } from "./helpers/cloud";

const TODAY = "2026-12-26";
const empty = () => createEmptyState(TODAY);
const card = (id: string) => ({ id, prompt: `p-${id}`, hint: "", answer: "a" });

/** Through storage and back, as a reload does. */
function reload(state: PlannerState) {
  const store = memory();
  saveState(store, state, "dayfold_planner_v3:u");
  return loadState(store, TODAY, "dayfold_planner_v3:u");
}
/** What another device reads from the cloud. */
const pulled = (docs: Docs) => fromDocs(docs, empty());
/** A Dayfold that does not know the two documents loads and re-saves the planner. */
function older(state: PlannerState): PlannerState {
  const { prefs, extras, ...rest } = state;
  void [prefs, extras];
  return rest;
}

describe("new optional fields in list items", () => {
  const base = createInitialState(TODAY);
  const cases: [string, (s: PlannerState) => PlannerState, (s: PlannerState) => unknown, unknown][] = [
    ["trip nights", (s) => ({ ...s, trips: s.trips.map((t) => ({ ...t, nights: 3 })) }), (s) => s.trips[0].nights, 3],
    ["goal jarId", (s) => ({ ...s, goals: s.goals.map((g) => ({ ...g, jarId: "j1" })) }), (s) => s.goals[0].jarId, "j1"],
    [
      "review priorities and word",
      (s) => ({ ...s, weeklyReviews: { "2026-12-21": { highlight: "a", nextFocus: "b", priorities: ["x", "y"], word: "calm" } } }),
      (s) => [s.weeklyReviews["2026-12-21"].priorities, s.weeklyReviews["2026-12-21"].word],
      [["x", "y"], "calm"],
    ],
    [
      "family week count",
      (s) => ({ ...s, family: s.family.map((m) => ({ ...m, weekStart: "2026-12-21", weekHelped: 2 })) }),
      (s) => [s.family[0].weekStart, s.family[0].weekHelped],
      ["2026-12-21", 2],
    ],
  ];
  for (const [name, set, read, want] of cases) {
    it(`${name}: load, save, toDocs and fromDocs keep it`, () => {
      const state = set(base);
      const loaded = reload(state);
      expect(loaded.problem).toBeNull();
      expect(read(loaded.state)).toEqual(want);
      expect(read(pulled(toDocs(loaded.state)))).toEqual(want);
    });
  }

  it("drops a value of the wrong kind, and only that", () => {
    const loaded = reload({ ...base, trips: base.trips.map((t) => ({ ...t, nights: "3" as never })) });
    expect(loaded.problem).toBe("repaired");
    expect(loaded.state.trips).toHaveLength(base.trips.length);
    expect(loaded.state.trips[0]).not.toHaveProperty("nights");
  });
});

describe("no document until something is set", () => {
  it("holds for the demo and a new account, through storage and the cloud", () => {
    for (const state of [empty(), createInitialState(TODAY)]) {
      const docs = toDocs(reload(state).state);
      expect(docs).not.toHaveProperty("data/prefs");
      expect(docs).not.toHaveProperty("data/extras");
      expect(pulled(docs)).not.toHaveProperty("prefs");
      expect(pulled(docs)).not.toHaveProperty("extras");
    }
    expect(isUntouchedDemo(createInitialState(TODAY))).toBe(true);
  });

  it("is not made by a default, a blank or nothing", () => {
    const s = empty();
    expect(setPref(s, "tiles", null)).toBe(s);
    expect(setPref(s, "name", "  ")).toBe(s);
    expect(setPref(s, "lead", 7 as never)).toBe(s);
    expect(setExtra(s, "booksGoal", null)).toBe(s);
    expect(setExtra(s, "gymName", "")).toBe(s);
    expect(setList(s, "cards", [])).toBe(s);
    expect(addPagesRead(s, TODAY, 0)).toBe(s);
    expect(addPagesRead(s, "today", 4)).toBe(s);
    expect(removePagesRead(s, TODAY, 4)).toBe(s);
    expect(prefsOf(s)).toEqual(DEFAULT_PREFS);
    expect(extrasOf(s).cards).toEqual([]);
  });

  it("keeps a default the person picked", () => {
    const s = setPref(empty(), "look", "light");
    expect(s.prefs?.set).toEqual({ look: "light" });
    expect(toDocs(s)["data/prefs"]).toEqual({ kept: 1, set: { look: "light" }, lists: {} });
  });

  it("keeps a document once made, also when a choice goes back to the default", () => {
    const s = setPref(setPref(empty(), "accent", "rose"), "accent", "blue");
    expect(s.prefs?.set).toEqual({ accent: "blue" });
    const back = setPref(s, "accent", undefined);
    expect(toDocs(back)["data/prefs"]).toEqual({ kept: 1, set: {}, lists: {} });
    expect(setPref(back, "lead", 45).prefs?.set).toEqual({ lead: 45 });
  });
});

describe("pages read", () => {
  it("is taken back exactly, leaving what was added since", () => {
    const first = addPagesRead(empty(), TODAY, 10);
    const both = addPagesRead(first, TODAY, 5);
    expect(removePagesRead(both, TODAY, 10).extras?.set.pagesRead).toEqual({ [TODAY]: 5 });
    expect(removePagesRead(both, TODAY, 5)).toEqual(first);
    expect(extrasOf(removePagesRead(first, TODAY, 10)).pagesRead).toEqual({});
  });
});

/** A planner with something in both documents, and a key a later version added. */
function chosen(): PlannerState {
  let s = setPref(empty(), "look", "dark");
  s = setList(s, "cards", [card("a"), card("b")]);
  s = addPagesRead(setExtra(s, "booksGoal", 12), TODAY, 7);
  return { ...s, prefs: { ...s.prefs!, set: { ...s.prefs!.set, glow: { on: true } } } };
}

describe("the two documents", () => {
  it("go through storage and the cloud with unknown keys kept", () => {
    const loaded = reload(chosen());
    expect(loaded.problem).toBeNull();
    const back = pulled(toDocs(loaded.state));
    expect(back.prefs).toEqual(chosen().prefs);
    expect(back.extras).toEqual(chosen().extras);
    expect(setPref(back, "lead", 60).prefs?.set.glow).toEqual({ on: true });
  });

  it("survive an older window's write, at the shape and merge level", () => {
    const here = chosen();
    const base = toDocs(here);
    // It saves without them; what was agreed with the server, or the window here, puts them back
    const saved = { ...older(here), tasks: addTask(empty(), { id: "t", title: "Call" }).tasks };
    const kept = keepDocs(saved, here);
    const docs = toDocs(kept);
    expect(docs["data/prefs"]).toEqual(base["data/prefs"]);
    expect(docs["data/extras"]).toEqual(base["data/extras"]);
    expect(diffDocs(base, docs).map((c) => c.doc)).toEqual(["data/tasks"]);
    // Without that it would ask the server to empty them, which the rules refuse by `kept`
    const wipe = diffDocs(base, toDocs(saved)).find((c) => c.doc === "data/prefs")!;
    expect(wipe.changes.map((c) => c.path.join("."))).toContain("kept");
    // And what the server sends back still reaches a window that had lost them
    const again = mergeDocs({}, toDocs(saved), base);
    expect(pulled(again).extras).toEqual(here.extras);
    expect(keepDocs(here, empty())).toBe(here);
  });

  it("add pages up from two devices, the same number too", () => {
    for (const [mine, theirs] of [[5, 5], [5, 9]]) {
      const start = addPagesRead(empty(), TODAY, 10);
      const base = toDocs(start);
      const merged = mergeDocs(base, toDocs(addPagesRead(start, TODAY, mine)), {
        "data/extras": toDocs(addPagesRead(start, TODAY, theirs))["data/extras"],
      });
      expect(extrasOf(pulled(merged)).pagesRead).toEqual({ [TODAY]: 10 + mine + theirs });
    }
    // Both made the document before either had heard of the other
    const made = mergeDocs({}, toDocs(addPagesRead(empty(), TODAY, 4)), {
      "data/extras": toDocs(addPagesRead(empty(), TODAY, 4))["data/extras"],
    });
    expect(extrasOf(pulled(made)).pagesRead).toEqual({ [TODAY]: 8 });
  });

  it("merge choices key by key and lists item by item", () => {
    const start = chosen();
    const base = toDocs(start);
    const mine = setList(setPref(start, "accent", "teal"), "cards", [card("a"), card("b"), card("c")]);
    const theirs = setList(setPref(start, "lead", 90), "cards", [card("b"), card("d")]);
    const server = { "data/prefs": toDocs(theirs)["data/prefs"], "data/extras": toDocs(theirs)["data/extras"] };
    const merged = pulled(mergeDocs(base, toDocs(mine), server));
    expect(prefsOf(merged)).toMatchObject({ accent: "teal", lead: 90, look: "dark" });
    expect(extrasOf(merged).cards.map((c) => c.id).sort()).toEqual(["b", "c", "d"]);
    // What is still to be sent brings the server to the same
    const diff = diffDocs({ ...base, ...server }, toDocs(merged));
    expect(diffDocs(applyChanges({ ...base, ...server }, diff), toDocs(merged))).toEqual([]);
  });
});

describe("the flashcard shown", () => {
  it("is held to the person's own number of cards", () => {
    const own = setList(empty(), "cards", Array.from({ length: 40 }, (_, i) => card(`c${i}`)));
    expect(reload({ ...own, flashcardIndex: 39 }).state.flashcardIndex).toBe(39);
    expect(reload({ ...setList(empty(), "cards", [card("a"), card("b")]), flashcardIndex: 3 }).state.flashcardIndex).toBe(1);
    expect(reload({ ...empty(), flashcardIndex: 1000 }).state.flashcardIndex).toBeLessThan(40);
  });
});

describe("changing the deck", () => {
  const at = (flashcardIndex: number, s = empty()) => ({ ...s, flashcardIndex });

  it("moves the shown card inside a first own card, and a shorter list", () => {
    const first = setList(at(3), "cards", [card("a")]);
    expect(first.flashcardIndex).toBe(0);
    expect(shownCard(first).card.id).toBe("a");
    const three = setList(empty(), "cards", [card("a"), card("b"), card("c")]);
    const less = setList(at(2, three), "cards", [card("a"), card("b")]);
    expect(less.flashcardIndex).toBe(0);
  });

  it("shows a card when a restore leaves the index past the end", () => {
    const restored = at(3, setList(empty(), "cards", [card("a")]));
    expect(shownCard(restored)).toMatchObject({ index: 0, card: { id: "a" } });
    expect(shownCard(at(3)).card).toBeDefined();
  });
});

describe("a damaged stored document", () => {
  it("counts as lost, so the original is kept", () => {
    for (const prefs of [{ set: [1] }, { lists: 3 }]) {
      expect(reload({ ...empty(), prefs: prefs as never }).problem).toBe("repaired");
    }
  });
});

describe("a family member's week", () => {
  const member = (weekStart: string, weekHelped: number, helpedCount: number) => ({
    ...empty(),
    family: [{ ...empty().family[0], weekStart, weekHelped, helpedCount }],
  });
  const merged = (base: PlannerState, mine: PlannerState, theirs: PlannerState) =>
    pulled(mergeDocs(toDocs(base), toDocs(mine), toDocs(theirs))).family[0];
  const base = member("2026-12-21", 5, 10);

  it("does not carry last week's count into a new week", () => {
    const old = member("2026-12-21", 6, 11);
    const fresh = member("2026-12-28", 1, 11);
    for (const [mine, theirs] of [[old, fresh], [fresh, old]]) {
      expect(merged(base, mine, theirs)).toMatchObject({ weekStart: "2026-12-28", weekHelped: 1, helpedCount: 12 });
    }
  });

  it("adds both devices' helps in one week, also a week the agreed copy had not seen", () => {
    const six = member("2026-12-21", 6, 11);
    expect(merged(base, six, six)).toMatchObject({ weekHelped: 7, helpedCount: 12 });
    const one = member("2026-12-28", 1, 11);
    expect(merged(base, one, one)).toMatchObject({ weekStart: "2026-12-28", weekHelped: 2, helpedCount: 12 });
  });
});

describe("the two documents through the sync engine", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const advance = () => vi.advanceTimersByTimeAsync(PUSH_DELAY + 10);

  it("are pushed and pulled, and pages from two devices add up", async () => {
    const cloud = createCloud({}, TODAY);
    const [a, b] = [cloud.device(advance), cloud.device(advance)];
    a.edit((s) => addPagesRead(setPref(s, "look", "dark"), TODAY, 6));
    await a.sync();
    await b.pull();
    expect(prefsOf(b.state).look).toBe("dark");
    expect(extrasOf(b.state).pagesRead).toEqual({ [TODAY]: 6 });

    a.connect(false);
    b.connect(false);
    a.edit((s) => addPagesRead(s, TODAY, 4));
    b.edit((s) => addPagesRead(s, TODAY, 4));
    a.connect(true);
    b.connect(true);
    await a.sync();
    await b.sync();
    await a.sync();
    expect(extrasOf(a.state).pagesRead).toEqual({ [TODAY]: 14 });
    expect(extrasOf(b.state).pagesRead).toEqual({ [TODAY]: 14 });
    expect(cloud.server.docs["data/extras"]).toMatchObject({ kept: 1, set: { pagesRead: { [TODAY]: 14 } } });
  });
});
