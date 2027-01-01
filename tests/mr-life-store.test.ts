/* Bills, receipts, shared lists and groceries through the real store actions. */
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { billDue } from "../src/lib/bills";
import { fromDocs, toDocs } from "../src/lib/cloud/shape";
import { rollTo } from "../src/lib/day";
import { planReminders } from "../src/lib/push/reminders";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import { PlannerProvider, usePlanner } from "../src/lib/store";
import type { PlannerState } from "../src/lib/types";

/* The provider keeps the planner in a ref that its actions write at once. A
   server render reaches both, and every value handed to a state setter. */
const seen = vi.hoisted(() => ({ planner: null as { current: unknown } | null, set: [] as unknown[] }));
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  const useRef = (first: unknown) => {
    const ref = react.useRef(first);
    if (first && typeof first === "object" && "currentDate" in first) seen.planner = ref;
    return ref;
  };
  const useState = (first: unknown) => {
    const [value, set] = react.useState(first);
    return [value, (next: unknown) => (seen.set.push(next), set(next))];
  };
  return { ...react, useRef, useState, default: { ...react, useRef, useState } };
});

const TODAY = "2026-12-27";
const demo = createInitialState(TODAY);
let api: ReturnType<typeof usePlanner>;
const state = () => seen.planner!.current as PlannerState;
const start = (planner: PlannerState) => {
  const Grab = () => {
    api = usePlanner();
    return null;
  };
  renderToString(createElement(PlannerProvider, null, createElement(Grab)));
  seen.planner!.current = planner;
};
const goTo = (day: string) => (seen.planner!.current = rollTo(state(), day));
const undo = () => {
  const toast = seen.set.findLast((x) => x && typeof x === "object" && "action" in x) as { action: { run: () => void } };
  toast.action.run();
};
beforeEach(() => {
  seen.set = [];
  start(demo);
});

describe("paying a bill", () => {
  const read = (s: PlannerState, name: string) => {
    const b = s.bills.find((x) => x.name === name)!;
    return b.paid ? "Paid" : billDue(b, s.currentDate).label;
  };
  const row = (name: string) => read(state(), name);
  const pay = (name: string) => api.payBill(state().bills.find((b) => b.name === name)!.id);
  // Pinned to the planner's own day: by the real clock these bills are long past
  const morning = new Date(`${TODAY}T09:00:00`).getTime();
  const alerts = (s: PlannerState) => JSON.stringify(planReminders(s, morning));

  it("early keeps it paid until the month after, here and on another device", () => {
    expect(row("Rent")).toBe("Due in 6 days");
    pay("Rent");
    for (const day of [TODAY, "2026-12-31", "2027-01-01", "2027-01-03", "2027-01-31"]) {
      goTo(day);
      expect(row("Rent")).toBe("Paid");
      expect(read(fromDocs(toDocs(state()), state()), "Rent")).toBe("Paid");
    }
    goTo("2027-02-01");
    expect(row("Rent")).toBe("Due tomorrow");
  });

  it("early sends no more alerts for that date", () => {
    expect(alerts(state())).toContain("Rent is due");
    pay("Rent");
    expect(alerts(state())).not.toContain("Rent is due");
    expect(alerts(state())).toContain("Electricity is due");
  });

  it("repairs an early payment saved by the version before", () => {
    seen.planner!.current = {
      ...demo,
      bills: demo.bills.map((b) => (b.name === "Rent" ? { ...b, paid: true, paidMonth: "2026-12" } : b)),
    };
    goTo("2027-01-03");
    expect(row("Rent")).toBe("Paid");
    goTo("2027-02-02");
    expect(row("Rent")).toBe("Due today");
  });

  it("late settles last month's, and leaves this month's to pay", () => {
    goTo("2027-01-01");
    expect(row("Electricity")).toBe("Overdue by 4 days");
    pay("Electricity");
    expect(row("Electricity")).toBe("Due in 27 days");
    goTo("2027-01-29");
    expect(row("Electricity")).toBe("Overdue by 1 day");
  });

  it("late offers Undo, as its button is for the next one by then", () => {
    goTo("2027-01-01");
    const before = state();
    pay("Electricity");
    expect(state()).not.toEqual(before);
    undo();
    expect(state()).toEqual(before);
  });

  it("can be taken back without forgetting the month before", () => {
    pay("Rent");
    pay("Rent");
    expect(row("Rent")).toBe("Due in 6 days");
    pay("Electricity");
    goTo("2027-01-05");
    expect(row("Electricity")).toBe("Due in 23 days");
    pay("Electricity");
    expect(row("Electricity")).toBe("Paid");
    pay("Electricity");
    expect(row("Electricity")).toBe("Due in 23 days");
  });
});

describe("a mistake on a list", () => {
  it("a receipt can be deleted, and Undo puts it back in its place", () => {
    const before = state().expenses;
    api.addExpense("Lunch", 5000, "Food");
    api.removeExpense(state().expenses[0].id);
    expect(state().expenses).toEqual(before);
    api.removeExpense(before[1].id);
    expect(state().expenses.map((e) => e.id)).toEqual([before[0].id, ...before.slice(2).map((e) => e.id)]);
    undo();
    undo();
    expect(state().expenses).toEqual(before);
  });

  it("a receipt does not come back into another day", () => {
    api.removeExpense(state().expenses[0].id);
    goTo("2026-12-28");
    undo();
    expect(state().expenses).toEqual([]);
  });

  it("so can a shared item", () => {
    const before = state().sharedLists;
    api.removeSharedListItem(before[2].id);
    expect(state().sharedLists).toHaveLength(before.length - 1);
    undo();
    expect(state().sharedLists).toEqual(before);
  });
});

describe("ticking groceries on a fresh planner", () => {
  it("keeps the tick, also on another device", () => {
    start(createEmptyState(TODAY));
    api.toggleGrocery("Red lentils");
    expect(state().groceries).toEqual([{ id: "g-red-lentils", text: "Red lentils", done: true }]);
    expect(fromDocs(toDocs(state()), createEmptyState(TODAY)).groceries).toEqual(state().groceries);
    api.toggleGrocery("Red lentils");
    expect(state().groceries[0].done).toBe(false);
  });
});
