/* Library, books and Journal: one group per bug from the morning review. */
import { readFileSync } from "node:fs";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { removeUserData, userKey } from "../src/lib/cloud/copy";
import { fromDocs, toDocs } from "../src/lib/cloud/shape";
import { addDays } from "../src/lib/dates";
import { rollTo } from "../src/lib/day";
import { validateState } from "../src/lib/persist";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";

const planner = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/lib/store", () => ({ usePlanner: () => planner.value }));
// Windows are drawn in place, as there is no page to hang them on
vi.mock("react-dom", async (original) => ({
  ...(await original<typeof import("react-dom")>()),
  createPortal: (node: unknown) => node,
}));

function memory() {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}
let store = memory();
beforeEach(() => {
  store = memory();
  vi.stubGlobal("localStorage", store);
  vi.stubGlobal("document", { querySelector: () => null, body: {} });
});

/** What a page or window shows when it opens. */
function show<P extends object>(what: ComponentType<P>, state: PlannerState, props = {} as P, owner = "guest") {
  planner.value = { state, owner, todayKey: state.currentDate };
  return renderToStaticMarkup(createElement(what, props));
}
const TODAY = "2026-12-27";

describe("half-written Journal text", async () => {
  const { draftKey, JournalView } = await import("../src/components/views/JournalView");
  const entry = { title: "Lunch with Asha", body: "We talked for hours", tagText: "friends", mood: "Great" };

  it("is there again when the Journal is opened", () => {
    store.setItem(draftKey("guest", "entry"), JSON.stringify(entry));
    store.setItem(draftKey("guest", "good"), JSON.stringify({ day: TODAY, items: ["Warm bread", "", ""] }));
    const page = show(JournalView, createEmptyState(TODAY));
    for (const text of ["Lunch with Asha", "We talked for hours", "friends", "Warm bread"]) expect(page).toContain(text);
    expect(page).not.toContain("begun");
  });
  it("outlives midnight, and says which day it is from", () => {
    store.setItem(draftKey("guest", "good"), JSON.stringify({ day: "2026-12-26", items: ["Typed at 23:59", "", ""] }));
    const page = show(JournalView, createEmptyState(TODAY));
    expect(page).toContain("Typed at 23:59");
    expect(page).toContain("begun 26 Dec");
  });
  it("belongs to one person, and signing out removes it", () => {
    store.setItem(draftKey("u1", "entry"), JSON.stringify(entry));
    expect(show(JournalView, createEmptyState(TODAY), {}, "guest")).not.toContain("Lunch with Asha");
    expect(show(JournalView, createEmptyState(TODAY), {}, "u1")).toContain("Lunch with Asha");
    store.setItem(userKey("u1"), "{}");
    removeUserData(store, "u1");
    expect(store.length).toBe(0);
  });
  it("that is damaged is left out, not shown", () => {
    for (const raw of ["{", "null", "[]", '{"title":1}', '{"day":"x","items":[""]}', `{"day":"${TODAY}","items":"no"}`]) {
      store.setItem(draftKey("guest", "entry"), raw);
      store.setItem(draftKey("guest", "good"), raw);
      expect(show(JournalView, createEmptyState(TODAY))).toContain("Three good things");
    }
  });
});

describe("a saved entry", async () => {
  const { JournalView } = await import("../src/components/views/JournalView");

  it("has a button that opens all of it", () => {
    const state = createEmptyState(TODAY);
    state.journalEntries = [
      { id: "e1", date: "27 Dec", dateKey: TODAY, title: "A long day", body: "One.\nTwo.\nThree.", mood: "Good", tags: [] },
      { id: "e2", date: "27 Dec", dateKey: TODAY, title: "Only a title", body: "", mood: "Good", tags: [] },
    ];
    const page = show(JournalView, state);
    expect(page).toMatch(/<button[^>]*aria-expanded="false"[^>]*>A long day<\/button>/);
    expect(page).toContain("Only a title");
    expect(page).not.toMatch(/<button[^>]*>Only a title<\/button>/);
  });
});

describe("days further back", async () => {
  const { firstDayOffset } = await import("../src/components/views/JournalView");
  const kept = createInitialState("2026-12-27").days;
  const only = (day: string) => ({ [day]: Object.values(kept)[0] });

  it("reach over every year with a record, also after New Year", () => {
    expect(addDays("2027-02-01", firstDayOffset("2027-02-01", only("2026-12-27")))).toBe("2026-01-01");
    const two = { ...only("2027-05-01"), ...only("2026-12-27") };
    expect(addDays("2028-01-01", firstDayOffset("2028-01-01", two))).toBe("2026-01-01");
  });
  it("reach to 1 January and over the mood chart's 30 days at least", () => {
    expect(firstDayOffset("2026-12-31", {})).toBe(-364);
    expect(firstDayOffset("2027-01-01", {})).toBe(-29);
    expect(firstDayOffset("2027-03-01", only("2027-02-01"))).toBe(-59);
  });
  it("can be picked from an earlier year's pixels, once there is one", async () => {
    const { JournalView } = await import("../src/components/views/JournalView");
    const demo = createInitialState(TODAY);
    expect(show(JournalView, demo)).not.toContain("Previous year");
    const page = show(JournalView, rollTo(demo, "2027-06-01"));
    expect(page).toContain("2027 in pixels");
    expect(page).toContain("Previous year");
  });
});

describe("a window opened from the book drawer", async () => {
  const { Dialog } = await import("../src/components/books/Dialog");

  it("lies above the drawer", () => {
    const layer = (html: string) => Number(/fixed inset-0 z-\[(\d+)\]/.exec(html)?.[1]);
    const drawer = layer(readFileSync("src/components/shared/Drawers.tsx", "utf8"));
    const question = layer(show(Dialog, createEmptyState(TODAY), { label: "This is a different file", onClose: () => {}, children: "" }));
    expect(drawer).toBeGreaterThan(0);
    expect(question).toBeGreaterThan(drawer);
  });
});

describe("the reader's keyboard", async () => {
  const { default: Reader } = await import("../src/components/books/Reader");

  it("starts on the page, so Space and the arrows scroll it and close nothing", () => {
    const state = createInitialState(TODAY);
    const page = show(Reader, state, { bookId: state.books[0].id, onClose: () => {} });
    const tag = (name: string) => page.match(/<[a-z]+[^>]*>/g)!.find((t) => t.includes(name))!;
    expect(tag('data-testid="reader-pages"')).toMatch(/tabindex="0"/i);
    expect(tag('data-testid="reader-pages"')).toContain("data-autofocus");
    expect(tag("Back to the shelf")).not.toContain("data-autofocus");
  });
});

describe("Add a book from the keyboard", async () => {
  const { default: AddBookDialog } = await import("../src/components/books/AddBookDialog");
  // The windows' own list of Tab stops
  const list = /const FOCUSABLE = ([^;]+);/.exec(readFileSync("src/components/shell/useDialog.ts", "utf8"))![1];
  const stops = new Function(`return ${list}`)() as string;

  it("reaches the PDF picker with Tab, and still starts on the title", () => {
    const page = show(AddBookDialog, createEmptyState(TODAY), { onClose: () => {} });
    const inputs = page.match(/<input[^>]*>/g)!;
    const picker = inputs.find((t) => t.includes('type="file"'))!;
    const listed = !stops.includes(':not([type="file"])') || /tabindex="0"/i.test(picker);
    expect(stops).toContain('[tabindex]:not([disabled]):not([tabindex="-1"])');
    expect(listed).toBe(true);
    expect(inputs.filter((t) => t.includes("data-autofocus"))).toHaveLength(1);
    expect(picker).not.toContain("data-autofocus");
  });
});

describe("the Journal of a planner that started empty", async () => {
  const { JournalView } = await import("../src/components/views/JournalView");

  it("shows no moods that were never logged, and invites a first entry", () => {
    const page = show(JournalView, createEmptyState(TODAY));
    expect(page).toContain("nothing logged yet");
    expect(page).not.toContain("Felt");
    expect(page).toMatch(/>0<\/span> days logged/);
    expect(page).toContain("No entries yet. Write your first one.");
    expect(page).not.toContain("Nothing matches");
  });
  it("leaves the demo as it was, without its entries too", () => {
    const page = show(JournalView, { ...createInitialState(TODAY), journalEntries: [] });
    expect(page).toContain("average 3.");
    expect(page).not.toMatch(/>0<\/span> days logged/);
  });
});

describe("a finished PDF read again", async () => {
  const { resumeAt } = await import("../src/lib/books/model");

  it("opens at the start, or where the shelf says it was put back to", () => {
    expect(resumeAt(300, 0, 300, 300)).toBe(1);
    expect(resumeAt(300, 120, 300, 300)).toBe(120);
  });
  it("still opens where this device stopped when nothing was put back", () => {
    expect(resumeAt(300, 300, 300, 300)).toBe(300);
    expect(resumeAt(300, 40, 5, 40)).toBe(5);
    expect(resumeAt(300, 40, 90, 40)).toBe(90);
    expect(resumeAt(300, 0, 7, 0)).toBe(7);
    expect(resumeAt(300, 0, 7)).toBe(7);
  });
});

describe("the reading goal", async () => {
  const { addBook, finishBook, finishCurrent, newlyRead, readIn } = await import("../src/lib/books/model");
  const { LibraryView } = await import("../src/components/views/LibraryView");
  const goal = (state: PlannerState) => Number(/(\d+) books this year/.exec(show(LibraryView, state))![1]);

  it("starts at 0 on New Year's Day", () => {
    const demo = createInitialState("2026-12-31");
    expect(goal(demo)).toBe(22);
    const newYear = rollTo(demo, "2027-01-01");
    expect(goal(newYear)).toBe(0);
    expect(show(LibraryView, newYear)).not.toContain("behind");
  });
  it("adds no made-up books to a planner that started empty", () => {
    expect(goal(createEmptyState(TODAY))).toBe(0);
  });
  it("counts a book in the year it was finished, also after a save and a sync", () => {
    const book = { id: "mine", title: "Mine", author: "", pages: 9, status: "reading" as const };
    for (const finish of [finishCurrent, (s: PlannerState) => finishBook(s, "mine")]) {
      const done = finish(addBook(createEmptyState("2027-02-03"), book));
      const saved = validateState(JSON.parse(JSON.stringify(done)), createEmptyState("2027-02-03"));
      expect(saved.lost).toBe(0);
      const synced = fromDocs(toDocs(saved.state), createEmptyState("2027-02-03"));
      expect([readIn(synced, "2026"), readIn(synced, "2027"), readIn(synced, "2028")]).toEqual([0, 1, 0]);
      expect(goal(synced)).toBe(1);
      expect(goal(rollTo(synced, "2028-01-01"))).toBe(0);
    }
  });
  it("takes a damaged day, as from an edited backup, for no day", () => {
    const [a] = createInitialState(TODAY).books;
    const state = { ...createEmptyState(TODAY), books: [{ ...a, status: "read" as const, finishedOn: 5 }] };
    expect(readIn(state as unknown as PlannerState, "2026")).toBe(1);
  });
  it("notices a book marked read in its drawer, which gives no day", () => {
    const [a, b] = createInitialState(TODAY).books.filter((x) => x.status !== "read");
    expect(newlyRead([a, b], [{ ...a, status: "read" }, b]).map((x) => x.id)).toEqual([a.id]);
    expect(newlyRead([a], finishBook({ ...createInitialState(TODAY), books: [a] }, a.id).books)).toEqual([]);
    expect(newlyRead([], [{ ...a, status: "read" }])).toEqual([]);
  });
});
