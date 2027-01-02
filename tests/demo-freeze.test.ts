/**
 * A visitor may still hold an earlier demo, untouched. It must not be offered as
 * their own at first sign-in. The planners in `fixtures/` were saved by running
 * the code of that time itself (commit cb50b26, and aa367e7 for the second
 * demo), not by the frozen copy.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isUntouchedDemo, toDocs } from "../src/lib/cloud/shape";
import { rollTo, tickTask } from "../src/lib/day";
import { FROZEN_DEMOS } from "../src/lib/demo";
import { loadState, migrateV2, STORAGE_KEY } from "../src/lib/persist";
import { createInitialState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";

const read = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"));

const planners = (file: string, label: string) =>
  Object.entries(read(file).planners as Record<string, PlannerState>).map(
    ([name, planner]) => [`${label} ${name}`, planner] as const,
  );

const saved = [
  ...["kolkata", "newyork", "auckland"].flatMap((zone) => planners(`demo-cb50b26-${zone}`, `cb50b26 ${zone}`)),
  ...["kolkata", "newyork", "utc"].flatMap((zone) => planners(`demo-v2-${zone}`, `v2 ${zone}`)),
];

/** As the app reads it from storage. */
const load = (planner: PlannerState) => {
  const raw = JSON.stringify(planner);
  return loadState({ getItem: (k) => (k === STORAGE_KEY ? raw : null), setItem: () => {} }, planner.currentDate);
};

const edits: Record<string, (s: PlannerState) => PlannerState> = {
  "a step": (s) => ({ ...s, steps: s.steps + 1 }),
  "a ticked task": (s) => tickTask(s, "t1"),
  "a deleted sticky note": (s) => ({ ...s, sticky: s.sticky!.slice(1) }),
  "a renamed person": (s) => ({ ...s, family: s.family.map((m, i) => (i ? m : { ...m, name: "Asha", edited: true })) }),
  "one thing fewer to schedule": (s) => ({ ...s, unscheduled: s.unscheduled.slice(1) }),
  "another figure for a past month": (s) => {
    const month = Object.keys(s.monthBaseline).sort()[0];
    return { ...s, monthBaseline: { ...s.monthBaseline, [month]: { ...s.monthBaseline[month], Food: 1 } } };
  },
};

describe("planners saved with an earlier demo", () => {
  it.each(saved)("%s loads whole and counts as untouched, on later days too", (_name, planner) => {
    const loaded = load(planner);
    // Nothing of what a visitor holds is rewritten or filled in by today's app
    expect(loaded.problem).toBeNull();
    expect(loaded.state).toEqual(planner);
    expect(isUntouchedDemo(loaded.state)).toBe(true);
    for (const day of ["2027-08-09", "2028-01-01"]) expect(isUntouchedDemo(rollTo(loaded.state, day))).toBe(true);
    // A demo from before Sticky never had its examples
    const old = { ...loaded.state };
    delete old.sticky;
    expect(isUntouchedDemo(old)).toBe(true);
  });

  it.each(saved)("%s does not count once anything is edited", (_name, planner) => {
    const { state } = load(planner);
    for (const [what, edit] of Object.entries(edits)) expect(isUntouchedDemo(edit(state)), what).toBe(false);
  });
});

describe("today's demo", () => {
  it.each(["2026-12-26", "2027-01-01", "2027-03-15"])("made on %s counts as untouched, and one edit ends it", (day) => {
    const s = createInitialState(day);
    expect(isUntouchedDemo(s)).toBe(true);
    expect(isUntouchedDemo(rollTo(s, "2027-07-04"))).toBe(true);
    for (const [what, edit] of Object.entries(edits)) expect(isUntouchedDemo(edit(s)), what).toBe(false);
  });
});

describe("v2 planners", () => {
  it("are migrated exactly as cb50b26 migrated them", () => {
    const { saved: v2, goals, migrated } = read("demo-cb50b26-v2");
    expect(JSON.parse(JSON.stringify(migrateV2(v2, goals)))).toEqual(migrated);
  });
});

/* ---------- The guard ---------- */

/** What decides whether a planner is the demo: its documents, on a few days. */
function fingerprint(create: (day: string) => PlannerState) {
  const sorted = (_key: string, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v;
  const docs = ["2026-12-26", "2027-01-01", "2027-03-15", "2027-06-30"].map((day) => toDocs(create(day)));
  return createHash("sha256").update(JSON.stringify(docs, sorted)).digest("hex").slice(0, 16);
}

/** One per demo there has been, oldest first. The last is today's; only add to this list. */
const DEMOS: string[] = ["21891e3ed2fb4e59", "87c28827a025cafa", "7909f06fd0b429a7"];

const HOW = `
The demo has changed. Browsers still hold the one before, so freeze it first:
 1. Copy the demo as it was BEFORE your change (git show <commit>:src/lib/seed.ts) into
    src/lib/demo/v${DEMOS.length}.ts, self-contained like v1.ts, and add it to FROZEN_DEMOS.
 2. Save planners made by that commit under tests/fixtures/ and test them here.
 3. Add the new fingerprint (the one received) to the END of DEMOS.
Never replace a fingerprint and never edit a frozen copy. (Only if toDocs itself changed how
it writes the same demo, and every line here fails at once, may the numbers be replaced.)`;

describe("demo fingerprint", () => {
  it("every earlier demo is frozen, unchanged", () => {
    expect(FROZEN_DEMOS.map(fingerprint), HOW).toEqual(DEMOS.slice(0, -1));
  });
  it("today's demo is the recorded one", () => {
    expect(fingerprint(createInitialState), HOW).toBe(DEMOS.at(-1));
  });
});
