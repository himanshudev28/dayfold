/* The Family page's data changes: each one, its Undo, and the week that rolls over on Monday. */
import { describe, expect, it } from "vitest";
import { renameGift } from "../src/lib/family/gifts";
import { addItem, clearTicked, removeItem, renameItem, setItemDone } from "../src/lib/family/lists";
import { addJob, editJob, passTurn, removeJob, weekHelpedOf, weekNotStarted } from "../src/lib/family/turns";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";

const FRI = "2027-01-01"; // its Monday is 2026-12-28
const SUN = "2027-01-03";
const MON = "2027-01-04";

const two = (): PlannerState => {
  const empty = createEmptyState(FRI);
  return { ...empty, family: [...empty.family, { ...empty.family[0], id: "ravi", name: "Ravi" }] };
};
const you = (s: PlannerState) => s.family[0];

describe("whose-turn jobs", () => {
  const base = addJob(two(), "j1", { name: "  Dishes ", icon: "dishes", currentId: "ravi" })!;

  it("adds a job with the person after the starter next", () => {
    expect(base.turnChores).toEqual([{ id: "j1", name: "Dishes", icon: "dishes", currentId: "ravi", nextId: you(base).id }]);
    expect(addJob(base, "j1", { name: "Again", icon: "pan", currentId: "ravi" })).toBeNull();
    expect(addJob(base, "j2", { name: "   ", icon: "pan", currentId: "ravi" })).toBeNull();
  });

  it("alone, the one person is both", () => {
    const solo = addJob(createEmptyState(FRI), "j1", { name: "Bins", icon: "trash", currentId: "gone" })!;
    expect(solo.turnChores[0].currentId).toBe(solo.family[0].id);
    expect(solo.turnChores[0].nextId).toBe(solo.family[0].id);
  });

  it("edits only what is given", () => {
    const renamed = editJob(base, "j1", { name: "Washing up", icon: "pan" })!;
    expect(renamed.turnChores[0]).toMatchObject({ name: "Washing up", icon: "pan", currentId: "ravi", nextId: you(base).id });
    const moved = editJob(base, "j1", { currentId: you(base).id })!;
    expect(moved.turnChores[0]).toMatchObject({ currentId: you(base).id, nextId: "ravi" });
    expect(editJob(base, "nope", { name: "x" })).toBeNull();
    expect(editJob(base, "j1", { name: " " })!.turnChores[0].name).toBe("Dishes");
  });

  it("deletes, and Undo puts it back where it was without touching later changes", () => {
    const more = addJob(base, "j2", { name: "Bins", icon: "trash", currentId: "ravi" })!;
    const removed = removeJob(more, "j1")!;
    expect(removed.state.turnChores.map((c) => c.id)).toEqual(["j2"]);
    const later = addJob(removed.state, "j3", { name: "Car", icon: "car", currentId: "ravi" })!;
    expect(removed.undo(later)!.turnChores.map((c) => c.id)).toEqual(["j1", "j2", "j3"]);
    expect(removed.undo(more)).toBeNull();
    expect(removeJob(removed.state, "j1")).toBeNull();
  });
});

describe("helped, counted by week", () => {
  const job = addJob(two(), "j1", { name: "Dishes", icon: "dishes", currentId: "ravi" })!;
  const ravi = (s: PlannerState) => s.family[1];

  it("passes the turn and counts for whoever did it", () => {
    const once = passTurn(job, "j1", FRI)!;
    expect(once.turnChores[0]).toMatchObject({ currentId: you(job).id, nextId: "ravi" });
    expect(ravi(once)).toMatchObject({ helpedCount: 1, weekStart: "2026-12-28", weekHelped: 1 });
    expect(you(once).helpedCount).toBe(0);
    expect(you(once).weekStart).toBeUndefined();
  });

  it("holds until Sunday, starts again on Monday, and keeps the total", () => {
    const week = passTurn(passTurn(passTurn(job, "j1", FRI)!, "j1", SUN)!, "j1", SUN)!;
    expect(weekHelpedOf(ravi(week), SUN)).toBe(2);
    expect(weekHelpedOf(ravi(week), MON)).toBe(0);
    expect(ravi(week).helpedCount).toBe(2);
    const next = passTurn(week, "j1", MON)!; // "you" are up
    const after = passTurn(next, "j1", MON)!; // then Ravi
    expect(ravi(after)).toMatchObject({ helpedCount: 3, weekStart: MON, weekHelped: 1 });
  });

  it("starts the demo's week from its all-time figures, once", () => {
    const demo = createInitialState(FRI);
    const id = demo.turnChores[0].id;
    const doer = demo.family.findIndex((m) => m.id === demo.turnChores[0].currentId);
    expect(weekNotStarted(demo.family)).toBe(true);
    const passed = passTurn(demo, id, FRI, true)!;
    expect(passed.family.map((m) => m.weekHelped)).toEqual(
      demo.family.map((m, i) => m.helpedCount + (i === doer ? 1 : 0))
    );
    expect(weekNotStarted(passed.family)).toBe(false);
    // A real account's old total is not this week's
    expect(weekHelpedOf(passTurn(demo, id, FRI)!.family[doer], FRI)).toBe(1);
  });

  it("ignores a job that is gone", () => {
    expect(passTurn(job, "nope", FRI)).toBeNull();
  });
});

describe("shared lists", () => {
  const add = (s: PlannerState, id: string, text: string) => addItem(s, id, "chores", text, "maya")!;
  const list = add(add(add(createEmptyState(FRI), "a", "Iron"), "b", "Mop"), "c", "Dust");
  const ids = (s: PlannerState) => s.sharedLists.map((i) => i.id);

  it("adds on top, renames and ticks", () => {
    expect(ids(list)).toEqual(["c", "b", "a"]);
    expect(addItem(list, "d", "chores", "  ", "maya")).toBeNull();
    expect(addItem(list, "a", "chores", "Twice", "maya")).toBeNull();
    expect(renameItem(list, "b", " Mop the hall ")!.sharedLists[1].text).toBe("Mop the hall");
    expect(renameItem(list, "b", " ")).toBeNull();
    expect(renameItem(list, "zz", "x")).toBeNull();
    expect(setItemDone(list, "a", true)!.sharedLists[2].done).toBe(true);
  });

  it("deletes one and Undo puts it back in place", () => {
    const removed = removeItem(list, "b")!;
    expect(ids(removed.state)).toEqual(["c", "a"]);
    expect(ids(removed.undo(removed.state)!)).toEqual(["c", "b", "a"]);
    expect(removed.undo(list)).toBeNull();
    expect(removeItem(list, "zz")).toBeNull();
  });

  it("clears only the ticked items of that list, and Undo restores only those", () => {
    let s = setItemDone(setItemDone(list, "c", true)!, "a", true)!;
    s = addItem(s, "g", "groceries", "Milk", "maya")!;
    s = setItemDone(s, "g", true)!;
    const cleared = clearTicked(s, "chores")!;
    expect(ids(cleared.state)).toEqual(["g", "b"]);
    const meanwhile = renameItem(cleared.state, "b", "Mop again")!;
    const back = cleared.undo(meanwhile)!;
    expect(back.sharedLists.map((i) => i.id).sort()).toEqual(["a", "b", "c", "g"]);
    expect(back.sharedLists.find((i) => i.id === "b")!.text).toBe("Mop again");
    expect(clearTicked(list, "chores")).toBeNull();
  });
});

describe("gift ideas", () => {
  const demo = createInitialState(FRI);
  const person = demo.birthdays.find((b) => b.gifts.length)!;
  const gift = person.gifts[0];

  it("rewords one idea and keeps its tick", () => {
    const next = renameGift(demo, person.id, gift.id, " A kite ")!;
    expect(next.birthdays.find((b) => b.id === person.id)!.gifts[0]).toEqual({ ...gift, text: "A kite" });
    expect(renameGift(demo, person.id, gift.id, "")).toBeNull();
    expect(renameGift(demo, person.id, "zz", "x")).toBeNull();
    expect(renameGift(demo, "zz", gift.id, "x")).toBeNull();
  });
});
