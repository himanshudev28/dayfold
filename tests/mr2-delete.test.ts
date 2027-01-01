/* Deleting a task, a calendar event or a journal entry: Undo, and what other devices see. */
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeleteButton } from "../src/components/shared/DeleteButton";
import { DayList, type DayActions } from "../src/components/calendar/DayDrawer";
import { buildItems } from "../src/components/views/CalendarView";
import { JournalView } from "../src/components/views/JournalView";
import { TodayView } from "../src/components/views/TodayView";
import { rollTo, tickTask } from "../src/lib/day";
import { PUSH_DELAY } from "../src/lib/cloud/sync";
import { removeEntry, removeEvent, removeTask, restoreItem } from "../src/lib/remove";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import type { CalendarEvent, JournalEntry, PlannerState } from "../src/lib/types";
import { createCloud, holding, task } from "./helpers/cloud";

const shown = vi.hoisted(() => ({ planner: {} as object }));
vi.mock("@/lib/store", async (load) => ({
  ...(await load<typeof import("../src/lib/store")>()),
  usePlanner: () => shown.planner,
}));

const DAY = "2027-03-10";
const event = (id: string, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id, date: DAY, title: id, category: "Me", tone: "violet", kind: "event", ...extra,
});
const entry = (id: string, dateKey: string): JournalEntry => ({
  id, date: "", dateKey, title: id, body: "text", mood: "Good", tags: ["x"],
});
const planner = (over: Partial<PlannerState> = {}): PlannerState => ({
  ...createEmptyState(DAY),
  tasks: [task("t1"), task("t2", { done: true, starred: true }), task("t3")],
  laterTasks: [task("l1", { date: "2027-03-12" }), task("l2", { date: "2027-03-12" }), task("l3", { date: "2027-04-01" })],
  calendarEvents: [event("e1"), event("e2", { kind: "task" }), event("e3"), event("rent", { kind: "bill", billId: "b1" })],
  journalEntries: [entry("j1", DAY), entry("j2", "2027-02-01"), entry("j3", "2026-12-31")],
  ...over,
});
const ids = (list: { id: string }[]) => list.map((x) => x.id);

describe("delete and undo", () => {
  const cases = [
    ["tasks", removeTask, ["t1", "t2", "t3"]],
    ["laterTasks", removeTask, ["l1", "l2", "l3"]],
    ["calendarEvents", removeEvent, ["e1", "e2", "e3"]],
    ["journalEntries", removeEntry, ["j1", "j2", "j3"]],
  ] as const;

  for (const [list, remove, all] of cases) {
    it(`${list}: takes only that one away, and puts it back in its place`, () => {
      const s = planner();
      const before = structuredClone(s);
      for (const id of all) {
        const { state, removed } = remove(s, id)!;
        expect(ids(state[list])).toEqual(ids(s[list]).filter((x) => x !== id));
        expect({ ...state, [list]: s[list] }).toEqual(s); // nothing else changed, XP included
        expect(restoreItem(state, removed)).toEqual(s);
      }
      expect(s).toEqual(before);
    });

    it(`${list}: Undo adds nothing when it is there again, and works after the list was emptied`, () => {
      const s = planner();
      const { state, removed } = remove(s, all[2])!;
      const back = restoreItem(state, removed);
      expect(restoreItem(back, removed)).toBe(back);
      expect(ids(restoreItem({ ...state, [list]: [] }, removed)[list])).toEqual([all[2]]);
      expect(remove(state, all[2])).toBeNull();
      expect(remove(s, "nothing")).toBeNull();
    });
  }

  it("does not double a scheduled task that was ticked elsewhere meanwhile", () => {
    const s = planner();
    const { state, removed } = removeTask(s, "l1")!;
    const ticked = { ...state, tasks: [...state.tasks, task("l1", { done: true })] };
    expect(restoreItem(ticked, removed)).toBe(ticked);
  });

  it("leaves what mirrors a bill or a birthday, in the demo too", () => {
    expect(removeEvent(planner(), "rent")).toBeNull();
    const demo = createInitialState("2026-12-27");
    const kept = demo.calendarEvents.filter((e) => !removeEvent(demo, e.id));
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.every((e) => e.kind === "bill" || e.kind === "birthday")).toBe(true);
    expect(demo.calendarEvents.filter((e) => e.billId).every((e) => kept.includes(e))).toBe(true);
  });

  it("keeps the XP of a finished task", () => {
    const s = tickTask(planner(), "t1");
    const { state } = removeTask(s, "t1")!;
    expect([state.level, state.xp]).toEqual([s.level, s.xp]);
  });
});

describe("the focus timer's task", () => {
  const running = { mode: 25 as const, taskId: "t1", endsAt: 5_000, secondsLeft: 60 };

  it("is let go, while the timer runs on, and is taken again by Undo", () => {
    const s = planner({ focusTimer: running });
    const { state, removed } = removeTask(s, "t1")!;
    expect(state.focusTimer).toEqual({ ...running, taskId: null });
    expect(restoreItem(state, removed).focusTimer).toEqual(running);
    // Another task picked meanwhile stays picked
    const other = { ...state, focusTimer: { ...running, taskId: "t3" } };
    expect(restoreItem(other, removed).focusTimer.taskId).toBe("t3");
  });

  it("is left alone when another task is deleted", () => {
    expect(removeTask(planner({ focusTimer: running }), "t3")!.state.focusTimer).toEqual(running);
  });
});

describe("with sync", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const advance = () => vi.advanceTimersByTimeAsync(PUSH_DELAY + 10);
  const pair = () => {
    const cloud = createCloud(planner(), DAY);
    return { ...cloud, a: cloud.device(advance), b: cloud.device(advance) };
  };
  const all = (s: PlannerState) =>
    [...s.tasks, ...s.laterTasks, ...s.calendarEvents, ...s.journalEntries].map((x) => x.id).sort();
  const wipe = (s: PlannerState) =>
    [removeTask(s, "t1")!, (n: PlannerState) => removeTask(n, "t2")!, (n: PlannerState) => removeTask(n, "l2")!,
      (n: PlannerState) => removeEvent(n, "e2")!, (n: PlannerState) => removeEntry(n, "j2")!]
      .reduce<PlannerState>((n, step) => (typeof step === "function" ? step(n).state : step.state), s);
  const left = ["e1", "e3", "j1", "j3", "l1", "l3", "rent", "t3"];

  it("reaches the other device, open or finished, and nothing comes back", async () => {
    const { server, a, b } = pair();
    await a.sync();
    await b.sync();
    a.edit(wipe);
    await a.sync();
    await b.sync();
    expect(all(b.state)).toEqual(left);
    // Neither an edit there, nor a restart, nor the next day brings it back
    b.edit((s) => ({ ...s, tasks: s.tasks.map((t) => ({ ...t, title: "new" })) }));
    await b.sync();
    b.boot();
    await b.sync();
    a.roll("2027-03-11");
    await a.sync();
    expect(all(a.state)).toEqual(left);
    expect([...holding(server, "t1"), ...holding(server, "t2"), ...holding(server, "l2")]).toEqual([]);
  });

  it("made offline still reaches the other device, which was busy with other things", async () => {
    const { a, b } = pair();
    await a.sync();
    await b.sync();
    a.connect(false);
    a.edit(wipe);
    b.edit((s) => ({ ...s, tasks: [...s.tasks, task("mine")], journalEntries: [entry("j0", DAY), ...s.journalEntries] }));
    await b.sync();
    a.connect(true);
    await a.sync();
    await b.sync();
    for (const d of [a, b]) expect(all(d.state)).toEqual([...left, "j0", "mine"].sort());
  });

  it("undone after it was sent, puts it back on both, in the same order", async () => {
    const { a, b } = pair();
    await a.sync();
    await b.sync();
    const { state, removed } = removeTask(a.state, "l2")!;
    a.edit(() => state);
    await a.sync();
    await b.sync();
    expect(ids(b.state.laterTasks)).toEqual(["l1", "l3"]);
    a.edit((s) => restoreItem(s, removed));
    await a.sync();
    await b.sync();
    for (const d of [a, b]) expect(ids(d.state.laterTasks)).toEqual(["l1", "l2", "l3"]);
  });

  it("empties last year's journal when its only entry goes", async () => {
    const { server, a, b } = pair();
    await a.sync();
    await b.sync();
    a.edit((s) => removeEntry(s, "j3")!.state);
    expect(a.report?.pendingCount).toBeGreaterThan(0);
    await a.sync();
    expect(a.report).toMatchObject({ syncStatus: "saved", pendingCount: 0 });
    expect(server.docs["data/journal-2026"]).toEqual({ entries: { items: {}, order: [] } });
    await b.sync();
    b.boot();
    await b.sync();
    for (const d of [a, b]) expect(ids(d.state.journalEntries)).toEqual(["j1", "j2"]);
  });
});

it("a deleted task does not turn up in the day's record", () => {
  const s = removeTask(planner(), "t2")!.state;
  expect(ids(rollTo(s, "2027-03-11").days[DAY].tasks)).toEqual([]);
});

describe("the delete buttons", () => {
  /** What the page offers to delete, in the order it shows them. */
  const offered = (View: ComponentType, state: PlannerState) => {
    const known: Record<string, unknown> = { state, todayKey: state.currentDate, owner: "guest", greetName: "" };
    shown.planner = new Proxy(known, { get: (all, name: string) => (name in all ? all[name] : () => {}) });
    const html = renderToStaticMarkup(createElement(View));
    return [...html.matchAll(/<button[^>]* aria-label="Delete ([^"]*)"/g)].map((m) => m[1]);
  };

  it("name every task on the Today page, starred ones first, and those from the calendar", () => {
    expect(offered(TodayView, planner())).toEqual(["t2", "t1", "t3", "e2"]);
  });

  it("are in the calendar's day list, but not for a bill", () => {
    // The day list is in a drawer, which a static page does not draw, so the list is drawn by itself
    const inDay = (state: PlannerState, date = state.currentDate) => {
      const items = buildItems(state, state.currentDate, [date.slice(0, 7)]).get(date) ?? [];
      const deletable = (i: (typeof items)[number]) =>
        i.source === "task" || (i.source === "event" && removeEvent(state, i.id) !== null);
      const actions = { deletable, eventOf: () => undefined } as unknown as DayActions;
      const List = () => createElement(DayList, { items, expanded: null, onExpand: () => {}, actions });
      return offered(List, state);
    };
    expect(inDay(planner()).sort()).toEqual(["e1", "e2", "e3", "t1", "t2", "t3"]);
    // Tasks for later are only seen in the calendar, on their own day
    const later = rollTo({ ...planner(), tasks: [], calendarEvents: [] }, "2027-03-11");
    expect(inDay(later)).toEqual([]);
    expect(inDay(rollTo(later, "2027-03-12"))).toEqual(["l1", "l2"]);
  });

  it("are on every journal entry, shown on hover or focus while its card is closed", () => {
    const journalEntries = [entry("j1", DAY), { ...entry("typo", DAY), body: "" }];
    expect(offered(JournalView, planner({ journalEntries }))).toEqual(["j1", "typo"]);
  });

  it("send the focus to the next row, and take one row for one press", () => {
    vi.stubGlobal("Node", { DOCUMENT_POSITION_FOLLOWING: 4 });
    const log: string[] = [];
    const el = (at: number) =>
      ({
        focus: () => log.push(`focus ${at}`),
        compareDocumentPosition: (other: { at: number }) => (other.at > at ? 4 : 2),
        at,
      }) as unknown as HTMLElement;
    const rows = [0, 1, 2].map(el);
    const press = (row: number, others: HTMLElement[], detail = 1) =>
      DeleteButton({ name: "x", others: () => others, last: () => el(9), onDelete: () => void log.push("delete") })
        .props.onClick({ detail, currentTarget: rows[row] });
    press(1, rows);
    press(2, rows);
    press(0, [rows[0]]);
    press(1, rows, 2); // the second click of a double click
    vi.unstubAllGlobals();
    expect(log).toEqual(["focus 2", "delete", "focus 1", "delete", "focus 9", "delete"]);
  });
});
