/* Health, Money and Family, as they read on screen for a given planner and day. */
import { createElement, type ComponentType } from "react";
import { groceryList, shownMeals } from "../src/lib/health/meals";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { billDue } from "../src/components/views/billDue";
import { FamilyView } from "../src/components/views/FamilyView";
import { HealthView } from "../src/components/views/HealthView";
import { MoneyView } from "../src/components/views/MoneyView";
import { rollTo } from "../src/lib/day";
import { setList } from "../src/lib/planner-docs";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";
import { fakePlanner } from "./helpers/planner";

const planner = vi.hoisted(() => ({ current: {} as object }));
vi.mock("@/lib/store", () => ({ usePlanner: () => planner.current }));

const TODAY = "2026-12-27";
const html = (View: ComponentType, state: PlannerState) => {
  planner.current = fakePlanner(state);
  return renderToString(createElement(View)).replace(/<!--.*?-->/g, "");
};
/** The words on the page, with single spaces. */
const words = (View: ComponentType, state: PlannerState) =>
  html(View, state).replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");

describe("a bill left unpaid into the next month", () => {
  const electricity = { dueDay: 28, paid: false, since: TODAY };

  it("stays overdue after the 1st", () => {
    expect(billDue(electricity, "2026-12-31").label).toBe("Overdue by 3 days");
    // The rollover writes "" for a bill that was never paid
    for (const paidMonth of [undefined, ""]) {
      expect(billDue({ ...electricity, paidMonth }, "2027-01-01")).toMatchObject({
        date: "2026-12-28",
        label: "Overdue by 4 days",
      });
    }
    expect(billDue(electricity, "2027-01-28").label).toBe("Due today");
  });

  it("is overdue the day after a due day of 31", () => {
    const last = { ...electricity, dueDay: 31 };
    expect(billDue(last, "2027-01-31").label).toBe("Due today");
    expect(billDue(last, "2027-02-01").label).toBe("Overdue by 1 day");
    expect(billDue(last, "2027-03-01").date).toBe("2027-02-28");
  });

  it("moves on once last month was paid, or was not tracked yet", () => {
    expect(billDue({ ...electricity, paidMonth: "2026-12" }, "2027-01-01").label).toBe("Due in 27 days");
    expect(billDue({ ...electricity, since: "2026-12-29" }, "2027-01-01").label).toBe("Due in 27 days");
    expect(billDue({ ...electricity, since: undefined }, "2027-01-01").label).toBe("Due in 27 days");
  });

  it("is named in Money on 1 January", () => {
    const text = words(MoneyView, rollTo(createInitialState(TODAY), "2027-01-01"));
    expect(text).toContain("Electricity is overdue");
    expect(text).toContain("Overdue by 4 days · ₹1,850");
  });
});

describe("a bill paid before its first tracked due day", () => {
  // Paid on 27 December for 2 January. The store keeps the month of the tap.
  const rent = { dueDay: 2, paid: false, paidMonth: "2026-12", since: TODAY };

  it("is not due again until the month after", () => {
    expect(billDue(rent, "2027-01-01").date).toBe("2027-02-02");
    expect(billDue(rent, "2027-01-03").label).toBe("Due in 30 days");
    expect(billDue(rent, "2027-02-02").label).toBe("Due today");
    expect(billDue(rent, "2027-02-03").label).toBe("Overdue by 1 day");
  });

  it("still counts a payment made on or after the first due day for its own month", () => {
    expect(billDue({ ...rent, dueDay: 27 }, "2027-01-03").date).toBe("2027-01-27");
    expect(billDue({ ...rent, paidMonth: "2027-01" }, "2027-02-01").date).toBe("2027-02-02");
  });
});

describe("the grocery list", () => {
  it("holds what the plan needs from one's own meals", () => {
    const meals = [
      { id: "a", name: "Lentil soup", ingredients: ["Red lentils", "Carrots", "Onions"] },
      { id: "b", name: "Chickpea curry", ingredients: ["Chickpeas", "Coconut milk", "Spinach", "Onions", "Rice"] },
    ];
    const text = words(HealthView, { ...setList(createEmptyState(TODAY), "meals", meals), plannedMeals: ["a", "b"] });
    expect(text).toContain("made from the plan Carrots Chickpeas Coconut milk Onions Red lentils Rice Spinach");
    expect(text).toContain("0/7 in basket");
    expect(text).not.toContain("groceries land here");
    // Family shows a list of its own
    expect(text).not.toContain("shared with Family");
  });

  it("keeps the saved ticks", () => {
    const demo = { ...createInitialState(TODAY), plannedMeals: ["mon"] };
    const list = groceryList(demo, shownMeals(demo, true));
    const ticked = list.filter((g) => g.done).length;
    expect(ticked).toBeGreaterThan(0);
    expect(words(HealthView, demo)).toContain(`${ticked}/${list.length} in basket`);
    expect(html(HealthView, demo).match(/dl-check/g)).toHaveLength(list.length);
    expect(words(HealthView, { ...demo, plannedMeals: [] })).toContain("groceries land here");
  });
});

describe("a fresh planner", () => {
  it("says plainly in Money that there are no bills or jars", () => {
    const text = words(MoneyView, createEmptyState(TODAY));
    expect(text).toContain("No savings goals yet No bills yet");
    expect(text).toContain("Bills & subscriptions No bills yet.");
    for (const claim of ["Every bill is paid", "of all goals saved", "a month · subscriptions"]) expect(text).not.toContain(claim);
  });

  it("says plainly in Family what is not there", () => {
    const text = words(FamilyView, createEmptyState(TODAY));
    for (const none of ["No whose-turn jobs yet.", "No birthdays added yet.", "No one to call yet.", "No plants yet.", "No jobs passed on yet", "Nothing on the chores list yet"]) {
      expect(text).toContain(none);
    }
    for (const claim of ["Tap Pass", "All done", "Tap a cake", "All caught up", "Everyone's had a drink", "leading", "Skip 3 days ahead", "Two days pass"]) {
      expect(text).not.toContain(claim);
    }
    // No bare "Whose turn" heading between the family and the birthdays
    expect(text).not.toContain("Whose turn Birthdays");
  });

  it("leaves the demo's wording alone", () => {
    const money = words(MoneyView, createInitialState(TODAY));
    for (const said of ["of all goals saved", "Next bill: Electricity", "a month · subscriptions"]) expect(money).toContain(said);
    const family = words(FamilyView, createInitialState(TODAY));
    for (const said of ["Tap Pass when a job is done", "Tap a cake to light it", "Skip 3 days ahead", "Two days pass", "You are leading this week"]) {
      expect(family).toContain(said);
    }
  });
});

describe("the 30-day bill strip", () => {
  /** Day, badge letter ("" once ticked) and month label of every strip column that has a badge or a label. */
  const strip = (state: PlannerState) =>
    [...html(MoneyView, state).matchAll(/<div class="flex w-\[46px\].*?(?=<div class="flex w-\[46px\]|<div class="mt-4 grid)/g)]
      .map(([column]) => ({
        day: Number(column.match(/tabular-nums">(\d+)</)![1]),
        badges: [...column.matchAll(/title="(\w+)[^>]*>(.*?)<\/span>/g)].map(([, name, inside]) =>
          inside.startsWith("<svg") ? `${name} paid` : name,
        ),
        label: column.match(/uppercase">(\w+)</)?.[1],
      }))
      .filter((c) => c.badges.length || c.label);
  const withRent = (state: PlannerState, rent: object) => ({
    ...state,
    bills: state.bills.filter((b) => b.name === "Rent").map((b) => ({ ...b, ...rent })),
  });

  it("does not tick next month's bill once this month's is paid", () => {
    const state = withRent(rollTo(createInitialState(TODAY), "2027-01-05"), { paid: true, paidMonth: "2027-01" });
    expect(strip(state)).toEqual([
      { day: 1, badges: [], label: "Feb" },
      { day: 2, badges: ["Rent"], label: undefined },
    ]);
  });

  it("ticks the day an early payment was for", () => {
    const state = withRent(createInitialState(TODAY), { paid: true, paidMonth: "2026-12" });
    const badge = { day: 2, badges: ["Rent paid"], label: undefined };
    expect(strip(state)).toEqual([{ day: 1, badges: [], label: "Jan" }, badge]);
    expect(strip(rollTo(state, "2027-01-02"))).toEqual([badge]);
  });
});

describe("a savings jar's time to go", () => {
  const bali = (state: PlannerState, change: object) =>
    words(MoneyView, { ...state, savingsJars: [{ ...state.savingsJars[0], ...change }] }).match(/Bali trip \d+ % (.*?) Goal in Plans/)?.[1];

  it("reads as before on first open", () => {
    const text = words(MoneyView, createInitialState(TODAY));
    expect(text).toMatch(/Bali trip \d+ % 3 mo to go · Mar 2027 /);
    expect(text).toMatch(/New laptop \d+ % 6 mo to go · Jun 2027 /);
    expect(text).toMatch(/Rainy-day fund \d+ % 4 mo to go · Apr 2027 /);
  });

  it("counts down as money goes in, and as time passes", () => {
    const state = createInitialState(TODAY);
    expect(bali(state, { saved: 110000 })).toBe("1 mo to go · Jan 2027");
    expect(bali(state, { saved: 120000 })).toBe("Goal reached");
    expect(bali(rollTo(state, "2027-02-01"), {})).toBe("3 mo to go · May 2027");
  });

  it("promises no month when nothing is put aside", () => {
    const state = createInitialState(TODAY);
    const text = words(MoneyView, { ...state, savingsJars: state.savingsJars.map((j) => ({ ...j, monthly: 0 })) });
    expect(text).toContain("New laptop 37 %");
    expect(text).not.toContain("mo to go");
  });
});

describe("the sleep card before tonight's plan is set", () => {
  const demo = createInitialState(TODAY);

  it("shows the length of the times drawn, and that they are not set yet", () => {
    const text = words(HealthView, rollTo(demo, "2026-12-28"));
    expect(text).toContain("7h 30m 23:15 → 06:45");
    expect(text).toContain("Wake 06:45 Not set yet");
    expect(text).not.toContain("A bit short");
    // The ring still counts nothing
    expect(text).toContain("—");
  });

  it("shows no times to someone who never set any", () => {
    const text = words(HealthView, createEmptyState(TODAY));
    expect(text).toContain("No night set");
    expect(text).toContain("Not set yet");
    expect(text).not.toContain("23:15");
  });

  it("judges the plan once it is set", () => {
    expect(words(HealthView, demo)).toContain("Wake 06:45 On target");
    expect(words(HealthView, { ...demo, sleepWakeMin: 300 })).toContain("5h 45m 23:15 → 05:00");
    expect(words(HealthView, { ...demo, sleepWakeMin: 300 })).toContain("Wake 05:00 A bit short");
  });
});

describe("the day in Health", () => {
  const demo = createInitialState(TODAY);

  it("marks today among the meals", () => {
    const marked = (state: PlannerState) =>
      [...html(HealthView, state).matchAll(/uppercase" style="color:var\(--dl-primary\)">(\w+)</g)].map((m) => m[1]);
    expect(marked(demo)).toEqual(["Sun"]);
    expect(marked(rollTo(demo, "2026-12-30"))).toEqual(["Wed"]);
    expect(marked(rollTo(demo, "2027-01-02"))).toEqual(["Sat"]);
  });

  it("names the last glass only when there was one", () => {
    expect(words(HealthView, demo)).toContain("Last glass 08:50 · tap the bottle for another");
    for (const state of [
      rollTo(demo, "2026-12-28"),
      createEmptyState(TODAY),
      // Undo leaves the time behind
      { ...demo, waterGlasses: 0 },
      { ...demo, waterLastTime: "" },
    ]) {
      expect(words(HealthView, state)).not.toContain("Last glass");
    }
    expect(words(HealthView, createEmptyState(TODAY))).toContain("No water yet today · tap the bottle for your first glass");
    expect(words(HealthView, { ...demo, waterLastTime: "" })).toContain("Tap the bottle for another");
  });
});
