/* Family, Money and Calendar for a real account, beside the demo. */
import { createElement, type ComponentType } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CalendarView } from "../src/components/views/CalendarView";
import { FamilyView } from "../src/components/views/FamilyView";
import { MoneyView } from "../src/components/views/MoneyView";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import { selfLook } from "../src/lib/selfLook";
import type { PlannerState } from "../src/lib/types";
import { fakePlanner } from "./helpers/planner";

const planner = vi.hoisted(() => ({ current: {} as object }));
vi.mock("@/lib/store", () => ({ usePlanner: () => planner.current }));

const TODAY = "2027-01-01";
const PHOTO = "https://lh3.googleusercontent.com/a/photo=s96";
const google = { uid: "u1", name: "Asha Rao", email: "asha@example.com", photo: PHOTO };

const html = (View: ComponentType, state: PlannerState, more: Record<string, unknown> = {}) => {
  planner.current = fakePlanner(state, { account: null, ...more });
  return renderToString(createElement(View)).replace(/<!--.*?-->/g, "");
};
const words = (View: ComponentType, state: PlannerState, more: Record<string, unknown> = {}) =>
  html(View, state, more).replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const account = (state: PlannerState, view: ComponentType, user: typeof google | null = google) =>
  words(view, state, { owner: "u1", account: user });

describe("selfLook", () => {
  const you = { name: "You", avatar: "/family/maya.webp" };
  it.each([
    ["the demo", you, null, "You", "/family/maya.webp"],
    ["Google's first name and photo", you, google, "Asha", PHOTO],
    ["a typed name over Google's", { ...you, name: "Ashu", edited: true }, google, "Ashu", PHOTO],
    ["a changed role, name left as You", { ...you, edited: true }, google, "Asha", PHOTO],
    ["a typed name signed out", { ...you, name: "Ashu", edited: true }, null, "Ashu", "/family/maya.webp"],
    ["no Google name", you, { name: "  ", photo: PHOTO }, "You", PHOTO],
    ["no Google photo", you, { name: "Asha", photo: null }, "Asha", ""],
  ])("%s", (_, member, user, name, avatar) => {
    expect(selfLook(member, user)).toEqual({ name, avatar });
  });
});

describe("Family for a real account", () => {
  const empty = createEmptyState(TODAY);

  it("shows the Google photo and first name, not the demo's portrait", () => {
    const page = html(FamilyView, empty, { owner: "u1", account: google });
    expect(page).toContain(PHOTO);
    expect(page).not.toContain("/family/");
    expect(account(empty, FamilyView)).toContain("Asha");
  });

  it("shows a letter, not the demo's portrait, while Google has not answered", () => {
    // A planner saved before new accounts lost the portrait still names it
    const saved = { ...empty, family: [{ ...empty.family[0], avatar: "/family/maya.webp" }] };
    expect(html(FamilyView, saved, { owner: "u1" })).not.toContain("/family/");
  });

  it("has no chores, no target and no demo controls of its own", () => {
    const text = account(empty, FamilyView);
    expect(text).toContain("Add two chores to spin");
    for (const built of ["Vacuum", "Laundry", "Car wash", "goal 6", "Skip 3 days", "Two days pass", "Arjun"]) {
      expect(text).not.toContain(built);
    }
  });

  it("spins over the person's own open shared chores", () => {
    const item = (id: string, text: string, done = false, list: "chores" | "groceries" = "chores") =>
      ({ id, text, done, list, assigneeId: "maya" });
    const one = { ...empty, sharedLists: [item("a", "Mop"), item("b", "Iron", true), item("c", "Rice", false, "groceries")] };
    expect(account(one, FamilyView)).toContain("Add two chores to spin");
    const two = { ...empty, sharedLists: [item("a", "Mop"), item("b", "Iron")] };
    const page = html(FamilyView, two, { owner: "u1", account: google });
    expect(page).toContain("2 chores on the wheel");
    expect(page).toContain('aria-label="Wheel with 2 chores"');
  });
});

describe("the budget on screen", () => {
  const spent = { id: "x1", label: "Chai", amount: 20, category: "Food" as const, time: "09:00" };

  it("is the demo's own in the demo", () => {
    const text = words(MoneyView, createInitialState(TODAY));
    expect(text).toContain("of ₹1,500 a day");
    expect(text).toContain("of ₹45,000 budget");
    expect(text).not.toContain("Set a budget");
  });

  it("is the person's once set", () => {
    const text = account({ ...createEmptyState(TODAY), monthBudget: 45000, dailyBudget: 800, expenses: [spent] }, MoneyView);
    expect(text).toContain("₹20 spent of ₹800 a day");
    expect(text).toContain("₹20 of ₹45,000 budget");
    expect(text).toContain("Left to spend today");
    expect(text).toContain("under budget");
    expect(text).not.toContain("Set a budget");
  });

  it("is not made up before one is set", () => {
    const state = { ...createEmptyState(TODAY), expenses: [spent] };
    const text = account(state, MoneyView);
    expect(text).toContain("Set a budget");
    expect(text).toContain("₹20 spent today");
    expect(text).toContain("no budget set");
    expect(text).not.toMatch(/of ₹|₹1,500\b|₹45,000|\bunder\b|\bover\b|Left to spend|% used/);
    expect(account(createEmptyState(TODAY), MoneyView)).toContain("Nothing recorded yet");
  });

  it("leaves the demo's earlier months out of an account that brought them", () => {
    const brought = createInitialState(TODAY);
    const own = account({ ...brought, monthBaseline: {} }, MoneyView);
    expect(account(brought, MoneyView)).toBe(own);
  });
});

describe("Coming up with nothing", () => {
  it("says so and offers to add", () => {
    const text = account(createEmptyState(TODAY), CalendarView);
    expect(text).toContain("Nothing coming up. Add an event");
    expect(text).not.toContain("– 0 things");
  });

  it("is not said for a birthday months away", () => {
    const birthday = { id: "b1", name: "Ravi", daysLeft: 63, dateLabel: "5 March", turns: 30, tone: "pink" as const, gifts: [] };
    const text = account({ ...createEmptyState(TODAY), birthdays: [birthday] }, CalendarView);
    expect(text).toContain("Ravi's birthday · 30");
    expect(text).not.toContain("Nothing coming up. Add an event");
  });

  it("is not said when something is", () => {
    expect(words(CalendarView, createInitialState(TODAY))).not.toContain("Add an event");
  });
});
