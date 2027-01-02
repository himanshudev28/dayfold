/** The demo as an Indian household, and the empty planner a new account starts with. */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { addDays } from "../src/lib/dates";
import { monthSpend } from "../src/lib/day";
import { budgetOf, formatMoney, monthBudget } from "../src/lib/money";
import { createEmptyState, createInitialState, MONTHLY_SPEND, SPEND_CATEGORIES } from "../src/lib/seed";

const DAYS = ["2026-12-26", "2027-01-02", "2027-01-14", "2027-01-15", "2027-03-31"];

/* Names, places, titles and writers of the demo before. Ids and family picture files stay (all lower case) */
const OLD = [
  "\\bAna\\b", "\\bLeo\\b", "\\bSam\\b", "\\bMum\\b", "\\bRosa\\b", "Grandma", "Lumen", "Riverside", "Christmas",
  "Spring cabin", "Blue Ridge", "Spotify", "Flat white", "Sourdough", "Oat milk", "Strawberries",
  "Lantern", "Iris Vale", "Salt & Ember", "Tomas Rhee", "A Quiet Kind of Fast", "Jules Oh", "North of the Orchard",
  "Lena Marr", "Small Rooms", "Pell Adair", "Cartographer", "Mina Sol", "Ninety Days of Bread", "Asha Fox",
  "Paper Moons", "Sade Ivers", "How Rivers Remember", "Kai Okafor", "The Slow Garden", "Rina Lee",
  "Field Notes on Joy", "Bea Hart", "Under the Copper Sky", "Rami Malik", "Atlas of Small Things", "Noor Haddad",
  "Tidewater", "Eli Cross", "lantern-keeper", "small-rooms", "cartographers-daughter", "paper-moons",
  "field-notes-on-joy", "atlas-of-small-things",
  "Avocado", "Black beans", "Broccoli", "Chickpeas", "Courgette", "Parmesan", "Pasta", "Salmon", "Tortillas",
];

describe("the demo", () => {
  it.each(DAYS)("made on %s holds nothing of the demo before, and no dollar", (day) => {
    const text = JSON.stringify(createInitialState(day));
    for (const word of OLD) expect(text, word).not.toMatch(new RegExp(word));
    expect(text).not.toContain("$");
  });

  it("has a budget of ₹45,000, and every month inside it", () => {
    const s = createInitialState("2026-12-26");
    expect(monthBudget(s)).toBe(45000);
    expect(budgetOf(s, true)).toEqual({ day: 1500, month: 45000 });
    expect(MONTHLY_SPEND.every((m) => m.amount < 45000)).toBe(true);
    expect(SPEND_CATEGORIES.reduce((sum, c) => sum + c.amount, 0)).toBe(MONTHLY_SPEND.at(-1)!.amount);
    // The anchor month adds up to the categories, today's three expenses included
    expect(monthSpend(s, "2026-12").total).toBe(29100);
    for (const day of DAYS) {
      const made = createInitialState(day);
      for (const month of Object.keys(made.monthBaseline)) {
        const { total } = monthSpend(made, month);
        expect(total).toBeLessThan(45000);
        expect(Number.isInteger(total)).toBe(true);
      }
    }
  });

  it("shows large sums in Indian grouping", () => {
    expect(formatMoney(150000)).toBe("₹1,50,000");
    expect(formatMoney(12345678)).toBe("₹1,23,45,678");
    expect(createInitialState("2026-12-26").savingsJars.map((j) => formatMoney(j.target))).toEqual([
      "₹1,20,000", "₹75,000", "₹2,00,000",
    ]);
  });

  it.each(DAYS)("made on %s has a mood on six past days and today, and three days of good things", (day) => {
    const s = createInitialState(day);
    const past = Object.values(s.days);
    expect(past).toHaveLength(6);
    for (const record of past) expect(record.mood).toBeGreaterThanOrEqual(0);
    expect(s.todayMood).toBe(3);
    expect(s.gratitude.every((line) => line.trim())).toBe(true);
    expect(s.gratitudeStreak).toBe(3);
    expect(s.gratitudeRun).toEqual({ n: 3, on: day });
    for (const back of [1, 2]) expect(s.days[addDays(day, -back)].gratitude.every(Boolean)).toBe(true);
    expect(s.days[addDays(day, -3)].gratitude).toEqual(["", "", ""]);
  });

  it("flies kites on the next 14 January, whatever day it was made", () => {
    const kite = (day: string) => createInitialState(day).calendarEvents.find((e) => e.id === "ce36")?.date;
    expect(DAYS.map(kite)).toEqual(["2027-01-14", "2027-01-14", "2027-01-14", "2028-01-14", "2028-01-14"]);
  });

  it("has a picture file for every book cover", () => {
    const covers = createInitialState("2026-12-26").books.flatMap((b) => (b.cover ? [b.cover] : []));
    expect(covers).toHaveLength(6);
    for (const cover of covers) {
      expect(existsSync(fileURLToPath(new URL(`../public${cover}`, import.meta.url))), cover).toBe(true);
    }
  });
});

describe("an empty planner", () => {
  it("has no habits, budget, mood or good things, and nothing of the demo's", () => {
    const s = createEmptyState("2027-01-02");
    expect(s.habits).toEqual([]);
    expect(s).not.toHaveProperty("monthBudget");
    expect(s).not.toHaveProperty("gratitudeRun");
    expect(s).not.toHaveProperty("sleepSetOn");
    expect(s.todayMood).toBeNull();
    expect(s.gratitude).toEqual(["", "", ""]);
    expect(s.gratitudeStreak).toBe(0);
    expect(s.days).toEqual({});
    expect([s.calendarEvents, s.bills, s.savingsJars, s.books, s.groceries, s.contacts]).toEqual([[], [], [], [], [], []]);
  });
});
