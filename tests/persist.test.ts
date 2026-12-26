import { describe, expect, it } from "vitest";
import {
  CORRUPT_KEY, loadState, saveState, STORAGE_KEY, V2_GOALS_KEY, V2_KEY,
} from "../src/lib/persist";
import { rollTo } from "../src/lib/day";
import { createInitialState, INITIAL_STATE } from "../src/lib/seed";

function memory(initial: Record<string, string> = {}, failOn: string[] = []) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (failOn.includes(k)) throw new Error("QuotaExceededError");
      data.set(k, v);
    },
  };
}
const TODAY = "2026-12-26";
const v3 = (patch: Record<string, unknown>) =>
  JSON.stringify({ ...createInitialState(TODAY), ...patch });

/** What the old app saved: the state without any of the new fields. */
function v2Blob() {
  const {
    schemaVersion, currentDate, days, monthBaseline, weekPlan, packed, plannedMeals,
    weeklyReviews, goalExtras, focusTimer, ...old
  } = structuredClone(INITIAL_STATE);
  void [schemaVersion, currentDate, days, monthBaseline, weekPlan, packed, plannedMeals, weeklyReviews, goalExtras, focusTimer];
  old.xp = 71;
  old.tasks.push({ id: "t-1", title: "Mine", category: "Work", duration: "5m", done: false, starred: false });
  old.habits[0].days[4] = false;
  old.gardenFlowers = [1, 1, 1, 1, 1, 7, 0];
  old.journalEntries = [
    { id: "je-9", date: "26 Dec", title: "New", body: "b", mood: "Good", tags: [] },
    ...old.journalEntries.map((e) => ({ ...e, dateKey: undefined })),
  ];
  old.calendarEvents = [
    ...old.calendarEvents.filter((e) => e.id !== "ce35").map((e) => (e.id === "ce5" ? { ...e, date: "2026-12-30", done: true } : e)),
    { id: "ce11", date: "2026-12-26", title: "retired", category: "Me" as const, tone: "violet" as const, kind: "task" as const },
    { id: "ce-5", date: "2026-12-28", title: "Own", category: "Family" as const, tone: "blue" as const, kind: "event" as const },
  ];
  return JSON.stringify(old);
}

describe("loading", () => {
  it("starts a demo for today when nothing is stored", () => {
    const r = loadState(memory(), "2027-05-05");
    expect(r).toMatchObject({ canSave: true, problem: null });
    expect(r.state.currentDate).toBe("2027-05-05");
  });

  it("has no real person's name in the demo, also in planners saved earlier", () => {
    expect(JSON.stringify(createInitialState(TODAY))).not.toContain("Himanshu");
    const [owner, ...others] = createInitialState(TODAY).family;
    const saved = v3({ family: [{ ...owner, name: "Himanshu" }, ...others] });
    expect(loadState(memory({ [STORAGE_KEY]: saved }), TODAY).state.family).toEqual([owner, ...others]);
  });
  it("round-trips v3 unchanged", () => {
    const state = rollTo(createInitialState(TODAY), "2026-12-29");
    const store = memory();
    expect(saveState(store, state)).toBe(true);
    const r = loadState(store, "2026-12-29");
    expect(r.state).toEqual(state);
    expect(store.data.has(CORRUPT_KEY)).toBe(false);
  });

  it("does not bring seed events back into v3 data", () => {
    const r = loadState(memory({ [STORAGE_KEY]: v3({ calendarEvents: [] }) }), TODAY);
    expect(r.state.calendarEvents).toEqual([]);
  });

  it("migrates v2 and leaves the v2 keys untouched", () => {
    const blob = v2Blob();
    const goals = JSON.stringify({ goal1: { target: "2028-01-01", notes: "keep", order: ["m2"], habitIds: ["h3"] } });
    const store = memory({ [V2_KEY]: blob, [V2_GOALS_KEY]: goals });
    const { state, canSave, problem } = loadState(store, "2027-02-02");
    expect({ canSave, problem }).toEqual({ canSave: true, problem: null });
    expect(state.currentDate).toBe(TODAY);
    expect(state.xp).toBe(71);
    expect(state.tasks.at(-1)?.title).toBe("Mine");
    expect(state.days["2026-12-25"].habitsDone).not.toContain("h1");
    expect(state.days["2026-12-21"].flowers).toBe(1);
    expect(state.goalExtras.goal1).toEqual({ target: "2028-01-01", notes: "keep", order: ["m2"], habitIds: ["h3"] });
    expect(state.goalExtras.goal2.target).toBe("2027-06-30");
    expect(state.journalEntries[0].dateKey).toBe(TODAY);
    expect(state.journalEntries[1].dateKey).toBe("2026-12-17");
    const ids = state.calendarEvents.map((e) => e.id);
    expect(ids).toContain("ce35");
    expect(ids).not.toContain("ce11");
    expect(state.calendarEvents.find((e) => e.id === "ce5")).toMatchObject({ date: "2026-12-30", done: true });
    expect(state.calendarEvents.find((e) => e.id === "ce-5")?.tone).toBe("pink");
    expect(store.data.get(V2_KEY)).toBe(blob);
    expect(store.data.get(V2_GOALS_KEY)).toBe(goals);
    expect(store.data.size).toBe(2);
  });

  it("prefers v3 over v2", () => {
    const r = loadState(memory({ [STORAGE_KEY]: v3({ xp: 5 }), [V2_KEY]: v2Blob() }), TODAY);
    expect(r.state.xp).toBe(5);
  });
});

describe("damaged data", () => {
  for (const raw of ["{oops", "null", "[1,2]", '"text"', "42", ""]) {
    it(`backs up unreadable v3 ${JSON.stringify(raw)}`, () => {
      const store = memory({ [STORAGE_KEY]: raw });
      const r = loadState(store, TODAY);
      expect(r).toMatchObject({ problem: "corrupt", canSave: true });
      expect(store.data.get(CORRUPT_KEY)).toBe(raw);
      expect(r.state.currentDate).toBe(TODAY);
    });
  }

  it("turns saving off when the copy fails", () => {
    const r = loadState(memory({ [STORAGE_KEY]: "{oops" }, [CORRUPT_KEY]), TODAY);
    expect(r).toMatchObject({ problem: "corrupt", canSave: false });
  });

  it("falls back to v2 when v3 is unreadable, keeping the v3 copy", () => {
    const store = memory({ [STORAGE_KEY]: "{oops", [V2_KEY]: v2Blob() });
    const r = loadState(store, TODAY);
    expect(r.state.xp).toBe(71);
    expect(r.problem).toBe("corrupt");
    expect(store.data.get(CORRUPT_KEY)).toBe("{oops");
  });

  it("copies unreadable v2 and starts the demo", () => {
    const store = memory({ [V2_KEY]: "{bad" });
    expect(loadState(store, TODAY).problem).toBe("corrupt");
    expect(store.data.get(CORRUPT_KEY)).toBe("{bad");
    expect(store.data.get(V2_KEY)).toBe("{bad");
  });

  it("survives every field being the wrong shape", () => {
    const keys = Object.keys(createInitialState(TODAY)).filter((k) => k !== "schemaVersion");
    for (const bad of [null, 7, "x", true, [], {}, [null, 1, "a", {}], { a: null }]) {
      for (const key of keys) {
        const { state } = loadState(memory({ [STORAGE_KEY]: v3({ [key]: bad }) }), TODAY);
        // Using the state must not throw
        expect(() => rollTo(state, "2027-02-01"), `${key}=${JSON.stringify(bad)}`).not.toThrow();
      }
    }
    // Hundreds of loads: slow on a busy machine
  }, 20_000);

  it("keeps the good parts and backs up the original", () => {
    const raw = v3({
      xp: "lots",
      steps: 1234,
      tasks: [null, 5, { title: "no id" }, { id: "a", title: "ok" }, { id: "b", title: 9, done: "y", subtasks: "no" }],
      habits: [{ id: "h1", name: "Water" }],
      days: { nonsense: {}, "2026-12-20": { steps: 10, tasks: "x" }, "2026-12-19": 4 },
    });
    const store = memory({ [STORAGE_KEY]: raw });
    const { state } = loadState(store, TODAY);
    expect(state.xp).toBe(38);
    expect(state.steps).toBe(1234);
    expect(state.tasks.map((t) => t.id)).toEqual(["a", "b"]);
    expect(state.tasks[1]).toMatchObject({ title: "", done: false });
    expect(state.tasks[1].subtasks).toEqual([]);
    expect(state.habits[0].days).toEqual(Array(7).fill(false));
    expect(Object.keys(state.days)).toEqual(["2026-12-20"]);
    expect(state.days["2026-12-20"]).toMatchObject({ date: "2026-12-20", steps: 10, tasks: [], mood: null });
    expect(store.data.get(CORRUPT_KEY)).toBe(raw);
  });

  it("uses empty, not demo, values for missing day data", () => {
    const { state } = loadState(memory({ [STORAGE_KEY]: JSON.stringify({ currentDate: TODAY }) }), TODAY);
    expect(state.tasks).toEqual([]);
    expect(state.expenses).toEqual([]);
    expect(state.days).toEqual({});
    expect(state.goals.length).toBeGreaterThan(0);
  });

  it("never saves over a newer schema", () => {
    const raw = v3({ schemaVersion: 4, xp: 9 });
    const store = memory({ [STORAGE_KEY]: raw });
    const r = loadState(store, TODAY);
    expect(r).toMatchObject({ problem: "newer", canSave: false });
    expect(r.state.xp).toBe(9);
    expect(store.data.get(STORAGE_KEY)).toBe(raw);
  });

  it("reports a blocked store and a failed save", () => {
    const blocked = { getItem: () => { throw new Error("SecurityError"); }, setItem: () => {} };
    expect(loadState(blocked, TODAY)).toMatchObject({ canSave: false, problem: "unavailable" });
    expect(saveState(memory({}, [STORAGE_KEY]), createInitialState(TODAY))).toBe(false);
  });
});
