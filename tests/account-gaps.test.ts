import { afterEach, describe, expect, it, vi } from "vitest";
import { ACCOUNT_START, endAccountStart } from "../src/components/shell/darkStart";
import { wasSignedIn } from "../src/lib/cloud/auth";
import { loadState, STORAGE_KEY, type Store } from "../src/lib/persist";
import { createEmptyState, createInitialState } from "../src/lib/seed";

const DAY = "2027-01-01";
const ACCOUNT = `${STORAGE_KEY}:u1`;

const holding = (entries: Record<string, string>): Store => ({
  getItem: (key) => entries[key] ?? null,
  setItem: () => {},
});

/** A saved planner with parts missing, as an older or damaged copy has. */
const gappy = () => {
  const state = { ...createEmptyState(DAY) } as Record<string, unknown>;
  for (const key of ["exercises", "family", "books", "trips", "groceries", "spanishXp", "spanishStreak", "gardenFlowers", "xp"])
    delete state[key];
  return JSON.stringify(state);
};

describe("a planner with gaps", () => {
  it("gets nothing from the demo when it is an account's", () => {
    const { state } = loadState(holding({ [ACCOUNT]: gappy() }), DAY, ACCOUNT);
    const empty = createEmptyState(DAY);
    for (const key of ["exercises", "family", "books", "trips", "groceries", "spanishXp", "spanishStreak", "gardenFlowers", "xp"] as const)
      expect(state[key], key).toEqual(empty[key]);
  });

  it("is still filled from the demo for a guest", () => {
    const { state } = loadState(holding({ [STORAGE_KEY]: gappy() }), DAY);
    expect(state.books.length).toBeGreaterThan(0);
    expect(state.exercises.length).toBeGreaterThan(0);
  });

  it("is empty, not the demo, when an account's cannot be read at all", () => {
    for (const held of [{}, { [ACCOUNT]: "{not json" }] as Record<string, string>[]) {
      const { state } = loadState(holding(held), DAY, ACCOUNT);
      expect(state.tasks).toEqual([]);
      expect(state.books).toEqual([]);
    }
  });
});

describe("createEmptyState", () => {
  it("has no demo exercises or portrait, and leaves the budget alone", () => {
    const empty = createEmptyState(DAY);
    expect(empty.exercises).toEqual([]);
    expect(empty.family).toHaveLength(1);
    expect(empty.family[0].avatar).toBe("");
    expect(empty.dailyBudget).toBe(createInitialState(DAY).dailyBudget);
  });

  it("does not change the demo", () => {
    createEmptyState(DAY);
    const demo = createInitialState(DAY);
    expect(demo.exercises.length).toBeGreaterThan(0);
    expect(demo.family[0].avatar).not.toBe("");
  });
});

describe("the account start-up script", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const page = (stored: Record<string, string>) => {
    const dataset: Record<string, string> = {};
    const localStorage = { getItem: (k: string) => stored[k] ?? null };
    vi.stubGlobal("window", { localStorage });
    vi.stubGlobal("localStorage", localStorage);
    vi.stubGlobal("document", { documentElement: { dataset } });
    return dataset;
  };
  const run = () => new Function(ACCOUNT_START)();

  it("hides the page for the hint wasSignedIn reads, for four seconds at most", () => {
    vi.useFakeTimers();
    const dataset = page({ dayfold_signed_in: "1" });
    expect(wasSignedIn()).toBe(true);
    run();
    expect("account" in dataset).toBe(true);
    vi.advanceTimersByTime(3999);
    expect("account" in dataset).toBe(true);
    vi.advanceTimersByTime(1);
    expect("account" in dataset).toBe(false);
  });

  it("leaves a guest's page alone, and is lifted when the planner is read", () => {
    const dataset = page({});
    run();
    expect("account" in dataset).toBe(false);
    dataset.account = "";
    endAccountStart();
    expect("account" in dataset).toBe(false);
  });
});
