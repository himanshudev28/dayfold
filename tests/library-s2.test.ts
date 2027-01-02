/* The Library's own data: pages read, the charts drawn from them, goals, book details and cards. */
import { describe, expect, it } from "vitest";
import { addBook } from "../src/lib/books/model";
import { addDays } from "../src/lib/dates";
import { addCard, answerCard, deckOf, deleteCard, editCard, moveCard, restoreCard, shownOf } from "../src/lib/library/cards";
import { HEAT_DAYS, readingHistory } from "../src/lib/library/charts";
import { coverTone, editBook } from "../src/lib/library/details";
import { goalsOf, parseGoal, setGoals } from "../src/lib/library/goals";
import { countRead, turnTo, turnedBy, undoTurn } from "../src/lib/library/pages";
import { addPagesRead, extrasOf, setList } from "../src/lib/planner-docs";
import { createEmptyState, createInitialState, SPANISH_CARDS } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";

const TODAY = "2027-01-02";
const own = () => addBook(createEmptyState(TODAY), { id: "mine", title: "Mine", author: "Me", pages: 100, status: "reading" });
const page = (s: PlannerState) => s.books[0].currentPage;
const read = (s: PlannerState) => extrasOf(s).pagesRead;

describe("pages read", () => {
  it("are counted when the page goes up, and stop at the last page", () => {
    const a = turnTo(own(), "mine", 10);
    expect(read(a)).toEqual({ [TODAY]: 10 });
    const b = turnTo(a, "mine", 999);
    expect(page(b)).toBe(100);
    expect(read(b)).toEqual({ [TODAY]: 100 });
    expect(turnTo(b, "mine", 100)).toBe(b);
    expect(turnTo(b, "gone", 5)).toBe(b);
  });

  it("are taken back by a turn back, never more than was counted today", () => {
    const a = turnTo(turnTo(own(), "mine", 50), "mine", 20);
    expect([page(a), read(a)]).toEqual([20, { [TODAY]: 20 }]);
    expect(read(turnTo(a, "mine", 0))).toEqual({});
    // Yesterday's pages are not today's to take
    const old = addPagesRead({ ...turnTo(own(), "mine", 0), books: [{ ...own().books[0], currentPage: 60 }] }, addDays(TODAY, -1), 60);
    const back = turnTo(old, "mine", 10);
    expect(read(back)).toEqual({ [addDays(TODAY, -1)]: 60 });
  });

  it("are undone exactly, keeping what was logged since", () => {
    const start = addPagesRead(own(), TODAY, 7);
    const turned = turnedBy(start, "mine", 10)!;
    const after = turnTo(start, "mine", turned.to);
    const undone = undoTurn(after, turned);
    expect([page(undone), read(undone)]).toEqual([0, { [TODAY]: 7 }]);
    // Read on since: the page stays, only this turn's pages come off
    const later = turnTo(after, "mine", 25);
    const late = undoTurn(later, turned);
    expect([page(late), read(late)]).toEqual([25, { [TODAY]: 22 }]);
    expect(turnedBy(turnTo(start, "mine", 100), "mine", 110)).toBeNull();
  });

  it("are not counted twice by a turn back and forward again", () => {
    // Page 60, none of it read today
    const old: PlannerState = { ...own(), books: [{ ...own().books[0], currentPage: 60 }] };
    const again = turnTo(turnTo(old, "mine", 0), "mine", 60);
    expect(read(again)).toEqual({});
    // Page 60, 14 of them read today
    const today = turnTo({ ...old, books: [{ ...old.books[0], currentPage: 46 }] }, "mine", 60);
    expect(read(turnTo(turnTo(today, "mine", 59), "mine", 60))).toEqual({ [TODAY]: 14 });
    expect(read(turnTo(turnTo(today, "mine", 0), "mine", 60))).toEqual({ [TODAY]: 14 });
    expect(read(turnTo(turnTo(today, "mine", 0), "mine", 100))).toEqual({ [TODAY]: 54 });
    // An overshoot that is taken back was never read
    const over = turnTo(turnTo(today, "mine", 100), "mine", 65);
    expect(read(over)).toEqual({ [TODAY]: 19 });
    expect(read(turnTo(over, "mine", 70))).toEqual({ [TODAY]: 24 });
  });

  it("are not taken twice by Undo after a turn back by hand", () => {
    const start = turnTo(own(), "mine", 19);
    const turned = turnedBy(start, "mine", 29)!;
    const back = turnTo(turnTo(start, "mine", turned.to), "mine", 19);
    const undone = undoTurn(back, turned);
    expect([page(undone), read(undone)]).toEqual([19, { [TODAY]: 19 }]);
    const part = undoTurn(turnTo(turnTo(start, "mine", turned.to), "mine", 25), turned);
    expect([page(part), read(part)]).toEqual([25, { [TODAY]: 19 }]);
    // Pages 20 to 25 went with the Undo: only those past them count now
    expect(read(turnTo(part, "mine", 29))).toEqual({ [TODAY]: 23 });
  });

  it("from the PDF reader are not counted again after another window has", () => {
    const open: PlannerState = { ...own(), books: [{ ...own().books[0], currentPage: 50 }] };
    const other = turnTo(open, "mine", 60);
    expect(countRead(other, "mine", 50)).toBe(other);
    // The reader's own pages, which the store saves without a mark
    const on = { ...other, books: [{ ...other.books[0], currentPage: 70 }] };
    const closed = countRead(on, "mine", 50);
    expect(read(closed)).toEqual({ [TODAY]: 20 });
    expect(countRead(closed, "mine", 50)).toBe(closed);
  });
});

describe("reading charts", () => {
  it("draw an account from what it logged, and nothing else", () => {
    const empty = readingHistory(createEmptyState(TODAY), TODAY, false);
    expect([empty.any, empty.run, empty.best, empty.daysRead, empty.average]).toEqual([false, 0, 0, 0, 0]);
    let s = own();
    s = addPagesRead(s, TODAY, 12);
    s = addPagesRead(s, addDays(TODAY, -1), 30);
    s = addPagesRead(s, addDays(TODAY, -3), 6);
    s = addPagesRead(s, addDays(TODAY, -HEAT_DAYS), 500);
    const h = readingHistory(s, TODAY, false);
    expect(h.bars.slice(-4)).toEqual([6, 0, 30, 12]);
    expect(h.heat).toHaveLength(HEAT_DAYS);
    expect([h.any, h.run, h.best, h.daysRead, h.average]).toEqual([true, 2, 30, 3, 12]);
  });

  it("keep a run that today has not ended yet", () => {
    const s = addPagesRead(addPagesRead(own(), addDays(TODAY, -1), 5), addDays(TODAY, -2), 5);
    expect(readingHistory(s, TODAY, false).run).toBe(2);
    expect(readingHistory(s, addDays(TODAY, 1), false).run).toBe(0);
  });

  it("keep the demo's built-in history, add to it, and date it from the day it was made", () => {
    const demo = createInitialState(TODAY);
    const h = readingHistory(demo, TODAY, true);
    expect(h.bars).toEqual([22, 35, 18, 0, 41, 30, 26, 12, 38, 44, 20, 0, 33, 14]);
    expect([h.run, h.heat[83], h.best]).toEqual([3, 41, 51]);
    const more = readingHistory(addPagesRead(demo, TODAY, 10), TODAY, true);
    expect([more.bars[13], more.heat[83]]).toEqual([24, 51]);
    // Opened a week later: the history has moved back, and today holds only what is logged
    const later = addDays(TODAY, 7);
    const old = readingHistory(addPagesRead(demo, later, 10), later, true);
    expect(old.bars).toEqual([12, 38, 44, 20, 0, 33, 14, 0, 0, 0, 0, 0, 0, 10]);
    // A signed-in planner that began as the demo gets none of it
    expect(readingHistory(demo, TODAY, false).any).toBe(false);
  });
});

describe("reading goals", () => {
  it("are none for an account and the demo's own in the demo until set", () => {
    expect(goalsOf(createEmptyState(TODAY), false)).toEqual({ books: null, pages: null });
    const demo = createInitialState(TODAY);
    expect(goalsOf(demo, true)).toEqual({ books: 24, pages: 28 });
    expect(setGoals(demo, true, { books: 24, pages: 28 })).toBe(demo);
    const set = setGoals(demo, true, { books: 30, pages: 28 });
    expect([goalsOf(set, true), extrasOf(set).pagesGoal]).toEqual([{ books: 30, pages: 28 }, null]);
    expect(goalsOf(setGoals(set, true, { books: null, pages: null }), true)).toEqual({ books: 24, pages: 28 });
  });
  it("read only whole numbers from 1 to 999", () => {
    expect(["", " ", "0", "-3", "abc", "1e9", " 12 ", "2.6"].map(parseGoal)).toEqual([null, null, null, null, null, 999, 12, 3]);
  });
});

describe("book details", () => {
  it("are saved together, without counting pages", () => {
    const at = turnTo(own(), "mine", 80);
    const next = editBook(at, "mine", { title: "  New Name ", author: " A ", pages: 50, coverTone: "coral" });
    expect(next.books[0]).toMatchObject({ title: "New Name", author: "A", initials: "NN", pages: 50, currentPage: 50, coverTone: "coral" });
    expect(read(next)).toEqual({ [TODAY]: 80 });
    const kept = editBook(next, "mine", { title: " ", author: "A", pages: NaN });
    expect(kept).toBe(next);
    expect(coverTone(next.books[0], "blue")).toBe("coral");
    expect(coverTone({ ...next.books[0], coverTone: "nonsense" as never }, "blue")).toBe("blue");
  });
});

describe("language cards", () => {
  const empty = createEmptyState(TODAY);
  const word = (n: string) => ({ answer: n, prompt: `${n} meaning`, hint: "" });
  const three = ["a", "b", "c"].reduce((s, n) => addCard(s, false, n, word(n)), empty);
  const ids = (s: PlannerState, demo = false) => deckOf(s, demo).map((c) => c.id);

  it("start empty for an account and built in for the demo", () => {
    expect(shownOf(empty, false)).toEqual({ deck: [], index: 0, card: undefined });
    expect(answerCard(empty, false, true)).toBe(empty);
    expect(deckOf(empty, true)).toBe(SPANISH_CARDS);
  });

  it("read safely with the index anywhere", () => {
    for (const at of [3, 7, 300, -1, NaN, 2.5, Infinity]) {
      expect(shownOf({ ...three, flashcardIndex: at }, false).card).toBeDefined();
      expect(shownOf({ ...empty, flashcardIndex: at }, false).card).toBeUndefined();
      expect(shownOf({ ...empty, flashcardIndex: at }, true).card).toBeDefined();
    }
  });

  it("need both sides, and answering goes round the deck", () => {
    expect(addCard(empty, false, "x", { answer: " ", prompt: "p", hint: "" })).toBe(empty);
    let s = three;
    const seen = [0, 1, 2, 3].map(() => {
      const id = shownOf(s, false).card!.id;
      s = answerCard(s, false, true);
      return id;
    });
    expect(seen).toEqual(["a", "b", "c", "a"]);
    expect(s.spanishXp).toBe(40);
  });

  it("are edited and reordered with the shown card following", () => {
    const onC = { ...three, flashcardIndex: 2 };
    const moved = moveCard(onC, false, "c", -1);
    expect([ids(moved), shownOf(moved, false).card!.id]).toEqual([["a", "c", "b"], "c"]);
    expect(moveCard(three, false, "a", -1)).toBe(three);
    expect(editCard(three, false, "b", { answer: "B", prompt: "p", hint: "h" }).extras).not.toEqual(three.extras);
    expect(editCard(three, false, "b", { answer: "", prompt: "p", hint: "" })).toBe(three);
  });

  it("are deleted and put back where they were, down to an empty deck", () => {
    const onC = { ...three, flashcardIndex: 2 };
    const gone = deleteCard(onC, false, "c");
    expect([ids(gone), shownOf(gone, false).index]).toEqual([["a", "b"], 0]);
    expect(ids(restoreCard(gone, false, deckOf(three, false)[2], 2))).toEqual(["a", "b", "c"]);
    const none = ["a", "b", "c"].reduce((s, id) => deleteCard(s, false, id), three);
    expect([ids(none), shownOf(none, false).card]).toEqual([[], undefined]);
    expect(ids(restoreCard(none, false, deckOf(three, false)[1], 1))).toEqual(["b"]);
  });

  it("turn the demo's into the person's own at the first change, without touching the built-in ones", () => {
    const before = JSON.stringify(SPANISH_CARDS);
    const s = deleteCard(empty, true, SPANISH_CARDS[0].id);
    expect(extrasOf(s).cards).toHaveLength(SPANISH_CARDS.length - 1);
    expect(ids(restoreCard(s, true, SPANISH_CARDS[0], 0), true)).toEqual(SPANISH_CARDS.map((c) => c.id));
    expect(JSON.stringify(SPANISH_CARDS)).toBe(before);
    // After the last of their own, the demo shows its built-in deck; Undo keeps just the one
    const one = setList(empty, "cards", [SPANISH_CARDS[0]]);
    const back = restoreCard(deleteCard(one, true, SPANISH_CARDS[0].id), true, SPANISH_CARDS[0], 0);
    expect(extrasOf(back).cards).toHaveLength(1);
  });
});
