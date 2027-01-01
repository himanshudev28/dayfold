import { describe, expect, it } from "vitest";
import { fromDocs, toDocs } from "../src/lib/cloud/shape";
import { rollTo } from "../src/lib/day";
import { jarOfGoal, jarPercent, setGoalJar } from "../src/lib/plans/goalJar";
import {
  addTrip, draftOf, draftProblem, editTrip, nightsOf, pictureOf, removeTrip, restoreTrip, sceneVariant, tripDates,
  type Trip, type TripDraft,
} from "../src/lib/plans/trips";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";

const TODAY = "2027-01-01";
const ids = () => {
  let n = 0;
  return () => `p${++n}`;
};
const draft: TripDraft = {
  title: " Hampi ", location: "Karnataka", start: "2027-01-10", nights: 3, picture: "hills", packing: "Hat\n\n Torch \n",
};
const added = () => addTrip(createEmptyState(TODAY), draft, "t1", ids());
const trip = (s: PlannerState, id = "t1") => s.trips.find((t) => t.id === id) as Trip;

describe("adding a trip", () => {
  it("stores what was typed, the countdown and the written dates", () => {
    expect(trip(added())).toMatchObject({
      title: "Hampi", location: "Karnataka", daysAway: 9, nights: 3, dates: "10–13 Jan 2027",
      picture: "hills", tone: "green", budget: 0, saved: 0,
      packing: [{ id: "p1", text: "Hat", done: false }, { id: "p2", text: "Torch", done: false }],
    });
  });

  it("does not add the same id twice", () => {
    const once = added();
    expect(addTrip(once, draft, "t1", ids())).toBe(once);
  });

  it("writes dates across months and for a single day", () => {
    expect(tripDates("2027-01-30", 3)).toBe("30 Jan – 2 Feb 2027");
    expect(tripDates("2027-03-05", 0)).toBe("5 Mar 2027");
  });

  it("says what is wrong", () => {
    expect(draftProblem(draft, TODAY, true)).toBeNull();
    expect(draftProblem({ ...draft, title: "  " }, TODAY, true)).toMatch(/name/);
    expect(draftProblem({ ...draft, start: "" }, TODAY, true)).toMatch(/first day/);
    expect(draftProblem({ ...draft, start: "2026-12-31" }, TODAY, true)).toMatch(/today or a later/);
    expect(draftProblem({ ...draft, start: "2026-12-31" }, TODAY, false)).toBeNull();
    expect(draftProblem({ ...draft, nights: 1.5 }, TODAY, true)).toMatch(/Nights/);
    expect(draftProblem({ ...draft, nights: -1 }, TODAY, true)).toMatch(/Nights/);
  });

  it("survives the trip to the cloud and back, picture and nights included", () => {
    const state = added();
    const back = fromDocs(toDocs(state), state);
    expect(trip(back)).toEqual(trip(state));
  });
});

describe("editing a trip", () => {
  const change = (patch: Partial<TripDraft>, state = added()) => {
    const before = draftOf(state, trip(state));
    return { state, result: editTrip(state, "t1", before, { ...before, ...patch }, () => "new") };
  };

  it("writes only what changed, and keeps the ids of the lines that stayed", () => {
    const { result } = change({ nights: 5, packing: "Torch\nCamera" });
    expect(trip(result!.next)).toMatchObject({ title: "Hampi", nights: 5, dates: "10–15 Jan 2027", daysAway: 9 });
    expect(trip(result!.next).packing).toEqual([{ id: "p2", text: "Torch", done: false }, { id: "new", text: "Camera", done: false }]);
  });

  it("keeps a change made elsewhere to a field left alone", () => {
    const state = added();
    const before = draftOf(state, trip(state));
    const elsewhere = { ...state, trips: [{ ...trip(state), location: "Goa" }] };
    const result = editTrip(elsewhere, "t1", before, { ...before, title: "Coast" }, () => "x");
    expect(trip(result!.next)).toMatchObject({ title: "Coast", location: "Goa" });
  });

  it("keeps packing lines added elsewhere, on save and on Undo", () => {
    const state = added();
    const before = draftOf(state, trip(state));
    const line = (id: string, text: string) => ({ id, text, done: false });
    const also = (s: PlannerState, id: string, text: string) => ({ ...s, trips: [{ ...trip(s), packing: [...trip(s).packing, line(id, text)] }] });
    const result = editTrip(also(state, "b1", "Charger"), "t1", before, { ...before, packing: "Torch\nMap" }, () => "new")!;
    expect(trip(result.next).packing.map((p) => p.text)).toEqual(["Torch", "Map", "Charger"]);
    const back = result.undo(also(result.next, "b2", "Soap"))!;
    expect(trip(back).packing.map((p) => p.text)).toEqual(["Hat", "Torch", "Charger", "Soap"]);
  });

  it("does not double a line added both here and elsewhere", () => {
    const state = added();
    const before = draftOf(state, trip(state));
    const elsewhere = { ...state, trips: [{ ...trip(state), packing: [...trip(state).packing, { id: "b1", text: "Map", done: false }] }] };
    const result = editTrip(elsewhere, "t1", before, { ...before, packing: before.packing + "\nMap" }, () => "new")!;
    expect((result?.next ? trip(result.next) : trip(elsewhere)).packing.map((p) => p.id)).toEqual(["p1", "p2", "b1"]);
  });

  it("does nothing when nothing changed or the trip has gone", () => {
    expect(change({}).result).toBeNull();
    const state = added();
    const before = draftOf(state, trip(state));
    expect(editTrip(removeTrip(state, "t1"), "t1", before, { ...before, title: "x" }, () => "x")).toBeNull();
  });

  it("is undone field by field, even after the day has turned", () => {
    const { state, result } = change({ start: "2027-02-01", picture: "city" });
    const later = rollTo(result!.next, "2027-01-03");
    const renamed = { ...later, trips: [{ ...trip(later), title: "Renamed since" }] };
    const back = trip(result!.undo(renamed)!);
    expect(back).toMatchObject({ title: "Renamed since", daysAway: 7, dates: trip(state).dates, picture: "hills", tone: "green" });
    expect(result!.undo(removeTrip(renamed, "t1"))).toBeNull();
  });
});

describe("deleting a trip", () => {
  const demo = createInitialState(TODAY);

  it("removes that one, and Undo puts it back in its place with the right countdown", () => {
    const gone = removeTrip(demo, "tr2");
    expect(gone.trips.map((t) => t.id)).toEqual(["tr1", "tr3"]);
    const later = rollTo(gone, "2027-01-04");
    const back = restoreTrip(later, demo, "tr2");
    expect(back.trips.map((t) => t.id)).toEqual(["tr1", "tr2", "tr3"]);
    expect(back.trips[1].daysAway).toBe(demo.trips[1].daysAway - 3);
    expect(restoreTrip(back, demo, "tr2")).toBe(back);
  });
});

describe("a trip saved before there was a choice", () => {
  const demo = createInitialState(TODAY);

  it("keeps the picture its colour had, and the two beaches are coloured differently", () => {
    expect(demo.trips.map(pictureOf)).toEqual(["beach", "hills", "beach"]);
    expect(sceneVariant("tr1")).not.toBe(sceneVariant("tr3"));
  });

  it("reads its nights from the written dates", () => {
    const old = (dates: string) => nightsOf({ ...demo.trips[0], nights: undefined, dates });
    expect(old("10–17 Jan 2027")).toBe(7);
    expect(old("30 Dec – 2 Jan 2027")).toBe(3);
    expect(old("sometime")).toBe(0);
  });
});

describe("a goal that follows a savings jar", () => {
  const demo = createInitialState(TODAY);
  const goal = demo.goals[0].id;
  const jar = demo.savingsJars[0];

  it("links, shows the jar, and unlinks", () => {
    const linked = setGoalJar(demo, goal, jar.id)!;
    expect(jarOfGoal(linked, linked.goals[0])).toBe(jar);
    expect(linked.goals.slice(1)).toEqual(demo.goals.slice(1));
    const unlinked = setGoalJar(linked, goal, "")!;
    expect("jarId" in unlinked.goals[0]).toBe(false);
  });

  it("ignores a jar or a goal that is not there, and a deleted jar reads as none", () => {
    expect(setGoalJar(demo, goal, "nope")).toBeNull();
    expect(setGoalJar(demo, "nope", jar.id)).toBeNull();
    expect(setGoalJar(demo, goal, "")).toBeNull();
    const linked = setGoalJar(demo, goal, jar.id)!;
    const deleted = { ...linked, savingsJars: linked.savingsJars.slice(1) };
    expect(jarOfGoal(deleted, deleted.goals[0])).toBeUndefined();
  });

  it("is kept by sync, and the percent stays within 0 and 100", () => {
    const linked = setGoalJar(demo, goal, jar.id)!;
    expect(fromDocs(toDocs(linked), linked).goals[0].jarId).toBe(jar.id);
    expect(jarPercent({ ...jar, saved: 50, target: 200 })).toBe(25);
    expect(jarPercent({ ...jar, saved: 500, target: 200 })).toBe(100);
    expect(jarPercent({ ...jar, target: 0 })).toBe(0);
  });
});
