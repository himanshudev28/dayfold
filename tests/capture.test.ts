import { extrasOf } from "../src/lib/planner-docs";
import { describe, expect, it } from "vitest";
import {
  applyCapture,
  CAPTURE_EXAMPLES,
  readCapture,
  splitCapture,
  undoCapture,
  type ApplyOptions,
} from "../src/lib/capture";
import { addGlasses, tickTask } from "../src/lib/day";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";

// Friday 1 January 2027, 10:00
const TODAY = "2027-01-01";
const NOW = 600;

const ids = () => {
  let n = 0;
  return (prefix: string) => `${prefix}-test-${++n}`;
};
const options = (more: Partial<ApplyOptions> = {}): ApplyOptions => ({ newId: ids(), at: "10:00", ...more });
const read = (text: string, more?: Parameters<typeof readCapture>[3]) => readCapture(text, TODAY, NOW, more);
const apply = (state: PlannerState, text: string, more?: Partial<ApplyOptions>) =>
  applyCapture(state, read(text), options(more));
const freeze = <T>(value: T): T => {
  if (value && typeof value === "object") Object.values(value).forEach(freeze);
  return Object.freeze(value) as T;
};
const demo = () => freeze(createInitialState(TODAY));
const empty = () => freeze(createEmptyState(TODAY));

describe("examples", () => {
  it("lists the five shown to the person", () => {
    expect(CAPTURE_EXAMPLES).toEqual([
      "Call Maa tomorrow at 6",
      "Chai ₹20",
      "Finish slides for 45 min",
      "2 glasses of water",
      "Dentist on Friday at 9",
    ]);
  });

  it.each<[string, object, string]>([
    ["Call Maa tomorrow at 6", { kind: "event", title: "Call Maa", date: "2027-01-02", time: "18:00" }, "Call Maa · Calendar · Sat 2 Jan 18:00"],
    ["Chai ₹20", { kind: "expense", label: "Chai", amount: 20, category: "Food" }, "Chai · ₹20 · Food · today"],
    ["Finish slides for 45 min", { kind: "task", title: "Finish slides", duration: "45m" }, "Finish slides · Today's list"],
    ["2 glasses of water", { kind: "water", glasses: 2 }, "2 glasses · Health · Water"],
    ["Dentist on Friday at 9", { kind: "event", title: "Dentist", date: "2027-01-08", time: "09:00" }, "Dentist · Calendar · Fri 8 Jan 09:00"],
  ])("%s", (text, expected, chip) => {
    const items = read(text);
    expect(items).toHaveLength(1);
    expect(items[0].read).toEqual(expected);
    expect(items[0].chip).toBe(chip);
    const result = apply(demo(), text);
    expect(result.added).toHaveLength(1);
    expect(result.left).toEqual([]);
    expect(undoCapture(result.state, result.undo)).toEqual(demo());
  });

  it("writes the other chips", () => {
    const chip = (text: string) => read(text)[0].chip;
    expect(chip("Buy milk")).toBe("Buy milk · Today's list");
    expect(chip("Gym tomorrow at 5pm")).toBe("Gym · Calendar · Sat 2 Jan 17:00");
    expect(chip("Gym today at 5pm")).toBe("Gym · Calendar · Today 17:00");
    expect(chip("Book flights on Monday")).toBe("Book flights · Tasks · Mon 4 Jan");
    expect(chip("Rent ₹1,20,000")).toContain("₹1,20,000");
    expect(chip("read 1 page")).toBe("1 page · Library · Reading");
    expect(chip("feeling good")).toBe("Good · Journal · Mood");
    expect(chip("goal: Run 5k")).toBe("Run 5k · Plans · Goals");
    expect(chip("note: hi")).toBe("hi · Day notes");
  });
});

describe("the comma table", () => {
  it.each<[string, string[]]>([
    ["buy milk, eggs, bread", ["buy milk, eggs, bread"]],
    ["buy milk, call Sam", ["buy milk", "call Sam"]],
    ["Chai ₹20, 2 glasses of water", ["Chai ₹20", "2 glasses of water"]],
    ["call Sam, ₹250", ["call Sam", "₹250"]],
    ["call Sam, feeling good", ["call Sam", "feeling good"]],
    ["call Sam, 20 pages", ["call Sam", "20 pages"]],
    ["lunch, ₹200", ["lunch, ₹200"]],
    ["Call Maa, tomorrow at 6", ["Call Maa, tomorrow at 6"]],
    ["Dentist on Friday, 9 am", ["Dentist on Friday, 9 am"]],
    ["Party on 5 Jan, 2027", ["Party on 5 Jan, 2027"]],
    ["Pay Sam ₹1,200", ["Pay Sam ₹1,200"]],
    ["buy milk; eggs", ["buy milk", "eggs"]],
    ["buy milk;; eggs;", ["buy milk", "eggs"]],
    ["note: milk, fresh bread; call Sam", ["note: milk, fresh bread; call Sam"]],
    ["Chai ₹20; Note: two words, more words; end", ["Chai ₹20", "Note: two words, more words; end"]],
    ["call Sam, note: bring cake, red candles", ["call Sam", "note: bring cake, red candles"]],
    ["Chai ₹20, note: call bank; ask about fee", ["Chai ₹20", "note: call bank; ask about fee"]],
    ["buy milk today, note: a, b; c d", ["buy milk today", "note: a, b; c d"]],
    ["Chai ₹20, goal: run, swim and bike", ["Chai ₹20", "goal: run, swim and bike"]],
    ["Chai ₹20, goal: get fit, sleep more", ["Chai ₹20", "goal: get fit, sleep more"]],
    ["Chai ₹20, goal: get fit, sleep more; buy shoes", ["Chai ₹20", "goal: get fit, sleep more", "buy shoes"]],
    ["goal: run far, sleep well", ["goal: run far, sleep well"]],
    ["goal: Run 5k; buy running shoes", ["goal: Run 5k", "buy running shoes"]],
    ["", []],
    [" ; ", []],
  ])("%s", (text, parts) => {
    expect(splitCapture(text, TODAY, NOW)).toEqual(parts);
  });

  it("can keep the line as one", () => {
    expect(read("buy milk, call Sam", { asOne: true })).toHaveLength(1);
    expect(read("buy milk; call Sam", { asOne: true })[0].text).toBe("buy milk; call Sam");
    expect(read("   ")).toEqual([]);
  });
});

describe("parts that need input", () => {
  it("stay behind with their message while the rest are added", () => {
    const result = apply(empty(), "buy milk; 450; 20 pages");
    expect(result.added.map((i) => i.text)).toEqual(["buy milk"]);
    expect(result.left.map((i) => i.text)).toEqual(["450", "20 pages"]);
    expect(result.left[0].message).toMatch(/Just a number/);
    expect(result.left[1].message).toBe("Start a book in the Library first.");
    expect(result.state.tasks).toHaveLength(1);
  });

  it("are marked before Enter when there is no book", () => {
    const [item] = read("20 pages", { noBook: true });
    expect(item.chip).toBeNull();
    expect(item.message).toBe("Start a book in the Library first.");
  });

  it("include water when the day is full, and pages past the end", () => {
    const full = { ...demo(), waterGlasses: 12 };
    expect(apply(full, "1 glass").left[0].message).toBe("Already at 12 glasses today.");
    expect(apply(full, "1 glass").state).toBe(full);
    const state = demo();
    const done = { ...state, books: state.books.map((b) => ({ ...b, currentPage: b.pages })) };
    expect(apply(done, "5 pages").added).toEqual([]);
  });
});

describe("adding", () => {
  it("puts every kind where it goes, in one change", () => {
    const before = demo();
    const { state, added } = apply(
      before,
      "buy milk; Book flights on Monday; Gym at 5pm for 30 min; Chai ₹20; 2 glasses of water; 10 pages; feeling great; goal: Run 5k; note: hello",
    );
    expect(added).toHaveLength(9);
    expect(state.tasks.at(-1)).toMatchObject({ title: "buy milk", done: false });
    expect(state.laterTasks.find((t) => t.title === "Book flights")?.date).toBe("2027-01-04");
    expect(state.calendarEvents.at(-1)).toMatchObject({ title: "Gym", time: "17:00", durationMin: 30, kind: "event" });
    expect(state.expenses[0]).toMatchObject({ label: "Chai", amount: 20, time: "10:00" });
    expect(state.waterGlasses).toBe(before.waterGlasses + 2);
    expect(state.waterLastTime).toBe("10:00");
    const book = before.books.find((b) => b.status === "reading")!;
    expect(state.books.find((b) => b.id === book.id)!.currentPage).toBe(book.currentPage + 10);
    expect(state.todayMood).toBe(4);
    expect(state.goals.at(-1)).toMatchObject({ title: "Run 5k", id: state.selectedGoalId });
    expect(state.notes.at(-1)).toMatchObject({ text: "hello", time: "10:00" });
  });
});

describe("undo", () => {
  const everything =
    "buy milk; Book flights on Monday; Gym at 5pm; Chai ₹20; 2 glasses of water; 1 glass; 10 pages; 5 pages; feeling great; feeling low; goal: Run 5k; goal: Swim; note: hello";

  it.each([
    ["the demo", demo],
    ["an empty planner", empty],
  ])("puts %s back exactly", (_name, make) => {
    const before = make();
    const { state, undo } = apply(before, everything);
    const back = undoCapture(state, undo);
    // The pages turned back leave an empty count and the furthest page counted behind
    expect(extrasOf(back).pagesRead).toEqual(extrasOf(before).pagesRead);
    const books = back.books.map(({ readTo, ...b }) => {
      expect(readTo ?? b.currentPage).toBe(b.currentPage);
      return b;
    });
    expect({ ...back, books, extras: before.extras }).toEqual(before);
  });

  it.each([11, 12])("takes back only the water really added, at %i", (glasses) => {
    const before = freeze({ ...createInitialState(TODAY), waterGlasses: glasses, waterLastTime: "08:00" });
    const { state, undo } = apply(before, "3 glasses of water");
    expect(state.waterGlasses).toBe(12);
    expect(undoCapture(state, undo)).toEqual(before);
  });

  it("keeps a later drink's time", () => {
    const before = demo();
    const { state, undo } = apply(before, "1 glass");
    const back = undoCapture(addGlasses(state, 1, "10:05"), undo);
    expect(back.waterLastTime).toBe("10:05");
    expect(back.waterGlasses).toBe(before.waterGlasses + 1);
  });

  it.each([
    ["today's", "buy milk"],
    ["a later day's", "buy milk on Monday"],
  ])("removes %s task ticked in between, with its block and XP", (_name, text) => {
    const before = demo();
    const { state, undo } = apply(before, text);
    const id = "t-test-1";
    const ticked = tickTask(state, id);
    const planned = { ...ticked, blocks: [...ticked.blocks, { ...ticked.blocks[0], id: `plan-${id}` }] };
    expect(undoCapture(planned, undo)).toEqual(before);
  });

  it("leaves a page, mood and selected goal changed in between", () => {
    const before = demo();
    const { state, undo } = apply(before, "10 pages; feeling great; goal: Run 5k");
    const book = state.books.find((b) => b.status === "reading")!;
    const other = before.goals[0].id;
    const changed = {
      ...state,
      books: state.books.map((b) => (b === book ? { ...b, currentPage: 200 } : b)),
      todayMood: 0,
      selectedGoalId: other,
    };
    const back = undoCapture(changed, undo);
    expect(back.books.find((b) => b.id === book.id)!.currentPage).toBe(200);
    expect(back.todayMood).toBe(0);
    expect(back.selectedGoalId).toBe(other);
    expect(back.goals).toEqual(before.goals);
  });

  it("keeps what else was added in between", () => {
    const before = demo();
    const first = apply(before, "buy milk; Chai ₹20");
    const second = applyCapture(first.state, read("call Sam"), options({ newId: () => "t-other" }));
    const back = undoCapture(second.state, first.undo);
    expect(back.tasks.map((t) => t.id)).toEqual([...before.tasks.map((t) => t.id), "t-other"]);
    expect(back.expenses).toEqual(before.expenses);
  });

  it("does nothing on another day or planner", () => {
    const { state, undo } = apply(demo(), "buy milk", { planner: "a" });
    expect(undoCapture({ ...state, currentDate: "2027-01-02" }, undo, "a").tasks).toBe(state.tasks);
    expect(undoCapture(state, undo, "b")).toBe(state);
    expect(undoCapture(state, undo, "a").tasks).toEqual(demo().tasks);
  });

  it("counts the day's pages once, only those really turned, and Undo takes them back", () => {
    const before = demo();
    const book = before.books.find((b) => b.status === "reading")!;
    const read = (s: PlannerState) => extrasOf(s).pagesRead[TODAY] ?? 0;
    const calls: unknown[] = [];
    const countPages = (s: PlannerState) => (calls.push(s), s);
    const { state, undo } = apply(before, "10 pages", { countPages });
    expect(read(state)).toBe(10);
    expect(calls).toEqual([]);
    expect(read(undoCapture(state, undo))).toBe(0);

    const end = apply(before, "999 pages");
    expect(read(end.state)).toBe(book.pages - book.currentPage);
    const back = undoCapture(end.state, end.undo);
    expect(back.books.find((b) => b.id === book.id)!.currentPage).toBe(book.currentPage);
    expect(read(back)).toBe(0);
  });

});
