/* The Health page's own content: meal ideas and groceries, the goals, the sleep times, the workout name. */
import { describe, expect, it } from "vitest";
import { fromDocs, toDocs } from "../src/lib/cloud/shape";
import { addGlasses } from "../src/lib/day";
import { GOALS, readGoal, readNight, setGoal, setNight, undoGoal, undoNight } from "../src/lib/health/goals";
import { gymName, setGymName, undoGymName } from "../src/lib/health/gym";
import {
  BUILT_IN_MEALS, addMeal, editMeal, groceryList, ingredientProblem, moveMeal, readIngredients, removeMeal, shownMeals, tickGrocery,
  undoAddMeal, undoEditMeal, undoRemoveMeal,
} from "../src/lib/health/meals";
import { validateState } from "../src/lib/persist";
import { createEmptyState, createInitialState } from "../src/lib/seed";

const DAY = "2027-03-10";
const empty = () => createEmptyState(DAY);
const dal = { name: "Dal and rice", ingredients: ["Toor dal", "Rice"] };
const names = (s: ReturnType<typeof empty>, demo = false) => shownMeals(s, demo).map((m) => m.name);

describe("meal ideas of an account", () => {
  it("starts with none, and makes no document until something is added", () => {
    const s = empty();
    expect(shownMeals(s, false)).toEqual([]);
    expect(removeMeal(s, false, "mon")).toBe(s);
    expect(moveMeal(s, false, "mon", 1)).toBe(s);
    expect(addMeal(s, false, "a", { name: "   ", ingredients: [] })).toBe(s);
    expect(s.extras).toBeUndefined();
  });

  it("adds, edits and moves a meal, and the planner keeps it through save and sync", () => {
    let s = addMeal(empty(), false, "a", dal);
    s = addMeal(s, false, "b", { name: " Poha  bowl ", ingredients: ["Poha", "poha", "", "rice"] });
    // One spelling for one thing to buy
    expect(shownMeals(s, false)[1]).toEqual({ id: "b", name: "Poha bowl", ingredients: ["Poha", "Rice"] });
    s = moveMeal(s, false, "b", -1);
    expect(names(s)).toEqual(["Poha bowl", "Dal and rice"]);
    expect(moveMeal(s, false, "b", -1)).toBe(s);
    s = editMeal(s, false, "a", { ...dal, name: "Dal fry" });
    expect(names(s)).toEqual(["Poha bowl", "Dal fry"]);
    expect(editMeal(s, false, "a", { ...dal, name: "Dal fry" })).toBe(s);
    expect(names(validateState(JSON.parse(JSON.stringify(s)), empty()).state)).toEqual(["Poha bowl", "Dal fry"]);
    expect(names(fromDocs(toDocs(s), s))).toEqual(["Poha bowl", "Dal fry"]);
  });

  it("deletes a meal with its place in the plan, and Undo puts both back", () => {
    let s = addMeal(addMeal(empty(), false, "a", dal), false, "b", { name: "Poha", ingredients: ["Poha"] });
    s = { ...s, plannedMeals: ["a", "b"] };
    const meal = shownMeals(s, false)[0];
    const gone = removeMeal(s, false, "a");
    expect(names(gone)).toEqual(["Poha"]);
    expect(gone.plannedMeals).toEqual(["b"]);
    const back = undoRemoveMeal(gone, false, meal, 0, true);
    expect(names(back)).toEqual(["Dal and rice", "Poha"]);
    expect(back.plannedMeals).toEqual(["b", "a"]);
    expect(undoRemoveMeal(back, false, meal, 0, true)).toBe(back);
  });

  it("can be emptied again and stays empty", () => {
    const s = removeMeal(addMeal(empty(), false, "a", dal), false, "a");
    expect(shownMeals(s, false)).toEqual([]);
    expect(shownMeals(fromDocs(toDocs(s), s), true)).toEqual([]);
  });

  it("takes back an add or an edit only while it is still the same", () => {
    const added = addMeal(empty(), false, "a", dal);
    expect(names(undoAddMeal(added, false, "a"))).toEqual([]);
    const before = shownMeals(added, false)[0];
    const edited = editMeal(added, false, "a", { ...dal, name: "Dal fry" });
    const after = shownMeals(edited, false)[0];
    expect(names(undoEditMeal(edited, false, before, after))).toEqual(["Dal and rice"]);
    const again = editMeal(edited, false, "a", { ...dal, name: "Dal tadka" });
    expect(undoEditMeal(again, false, before, after)).toBe(again);
  });
});

describe("meal ideas in the demo", () => {
  const demo = () => createInitialState(DAY);

  it("shows the built-in ones and stores nothing", () => {
    expect(names(demo(), true)).toEqual(BUILT_IN_MEALS.map((m) => m.name));
    expect(demo().extras).toBeUndefined();
  });

  it("copies them on the first change, so none is lost", () => {
    const s = addMeal(demo(), true, "a", dal);
    expect(names(s, true)).toEqual([...BUILT_IN_MEALS.map((m) => m.name), "Dal and rice"]);
    const fewer = removeMeal(demo(), true, "mon");
    expect(names(fewer, true)).toHaveLength(6);
    expect(fewer.plannedMeals).toEqual(["tue", "wed", "thu", "fri"]);
  });
});

describe("the grocery list", () => {
  it("holds what the tapped meals need, and keeps the ticks", () => {
    let s = addMeal(addMeal(empty(), false, "a", dal), false, "b", { name: "Pulao", ingredients: ["Rice", "Peas"] });
    expect(groceryList(s, shownMeals(s, false))).toEqual([]);
    s = tickGrocery({ ...s, plannedMeals: ["a", "b"] }, "Rice");
    expect(groceryList(s, shownMeals(s, false))).toEqual([
      { text: "Peas", done: false }, { text: "Rice", done: true }, { text: "Toor dal", done: false },
    ]);
    expect(tickGrocery(s, "Rice").groceries).toMatchObject([{ id: "g-rice", done: false }]);
  });

  it("gives words in any script their own item", () => {
    const s = tickGrocery(tickGrocery(empty(), "चावल"), "दाल");
    expect(new Set(s.groceries.map((g) => g.id)).size).toBe(2);
    expect(tickGrocery(empty(), "Coconut milk").groceries[0].id).toBe("g-coconut-milk");
  });

  it("reads ingredients from lines or commas", () => {
    expect(readIngredients("Rice, Dal\n\n  Ghee ,rice")).toEqual(["Rice", "Dal", "Ghee"]);
    expect(readIngredients(Array.from({ length: 40 }, (_, i) => `x${i}`).join("\n"))).toHaveLength(30);
  });
});

describe("goals", () => {
  it("reads only a number inside its limits", () => {
    expect(readGoal("waterGoal", "10")).toBe(10);
    for (const bad of ["0", "13", "", "-2", "a", "1e1"]) expect(readGoal("waterGoal", bad)).toBeNull();
    expect(readGoal("stepsGoal", "10,000")).toBe(10000);
    expect(readGoal("stepsGoal", "7777")).toBe(8000);
    expect(readGoal("stepsGoal", "200")).toBeNull();
    expect(readGoal("stepsGoal", "60000")).toBeNull();
  });

  it("never allows a water goal higher than a day can count", () => {
    let s = empty();
    for (let i = 0; i < 20; i++) s = addGlasses(s, 1, "10:00");
    expect(GOALS.waterGoal.max).toBe(s.waterGlasses);
  });

  it("is saved, synced, and undone only while unchanged", () => {
    const s = setGoal(empty(), "waterGoal", 10);
    expect(fromDocs(toDocs(s), s).waterGoal).toBe(10);
    expect(undoGoal(s, "waterGoal", 8, 10).waterGoal).toBe(8);
    const later = setGoal(s, "waterGoal", 6);
    expect(undoGoal(later, "waterGoal", 8, 10)).toBe(later);
  });
});

describe("sleep times", () => {
  it("reads a night inside the dial's range", () => {
    expect(readNight("23:00", "07:00")).toEqual({ bedMin: 1380, wakeMin: 420 });
    expect(readNight("00:30", "08:00")).toEqual({ bedMin: 30, wakeMin: 480 });
    for (const [bed, wake] of [["", "07:00"], ["19:00", "07:00"], ["23:00", "11:00"], ["07:00", "06:00"], ["23:00", "23:30"]]) {
      expect(readNight(bed, wake)).toHaveProperty("problem");
    }
  });

  it("counts for today, and Undo leaves no trace of it", () => {
    const s = empty();
    const night = { bedMin: 1380, wakeMin: 420 };
    const set = setNight(s, night);
    expect(set.sleepSetOn).toBe(DAY);
    expect(undoNight(set, s, DAY, night)).toEqual(s);
    const moved = setNight(set, { bedMin: 1320, wakeMin: 420 });
    expect(undoNight(moved, s, DAY, night)).toBe(moved);
  });
});

describe("the workout name", () => {
  it("is the person's, with the demo's own only in the demo", () => {
    const s = empty();
    expect(gymName(s, false)).toBe("");
    expect(gymName(s, true)).toBe("Upper body + core");
    expect(setGymName(s, "  ")).toBe(s);
    const named = setGymName(s, " Push   day ");
    expect(gymName(named, false)).toBe("Push day");
    expect(gymName(fromDocs(toDocs(named), named), true)).toBe("Push day");
    expect(gymName(undoGymName(named, "", "Push day"), false)).toBe("");
    const again = setGymName(named, "Legs");
    expect(undoGymName(again, "", "Push day")).toBe(again);
  });
});

describe("spelling, commas and ids of ingredients", () => {
  const first = (s: ReturnType<typeof empty>) => shownMeals(s, false)[0];

  it("keeps a change of capital letters, and still makes one thing to buy", () => {
    let s = addMeal(empty(), false, "a", { name: "Dal", ingredients: ["toor dal"] });
    s = tickGrocery({ ...s, plannedMeals: ["a", "b"] }, "toor dal");
    const edited = editMeal(s, false, "a", { name: "Dal", ingredients: ["Toor Dal"] });
    expect(first(edited).ingredients).toEqual(["Toor Dal"]);
    // A meal added later takes the new spelling, not the one on the ticked item
    const more = addMeal(edited, false, "b", { name: "Sambar", ingredients: ["TOOR DAL"] });
    expect(shownMeals(more, false)[1].ingredients).toEqual(["Toor Dal"]);
    expect(groceryList(more, shownMeals(more, false))).toEqual([{ text: "Toor Dal", done: true }]);
    // Unticking and ticking again works on the same saved item
    const off = tickGrocery(more, "Toor Dal");
    expect(off.groceries).toEqual([{ id: "g-toor-dal", text: "toor dal", done: false }]);
    expect(tickGrocery(off, "Toor Dal").groceries).toEqual([{ id: "g-toor-dal", text: "toor dal", done: true }]);
  });

  it("merges two meals that spell one thing differently", () => {
    let s = addMeal(addMeal(empty(), false, "a", { name: "A", ingredients: ["onions"] }), false, "b", { name: "B", ingredients: ["onions"] });
    s = editMeal(s, false, "b", { name: "B", ingredients: ["Onions"] });
    s = { ...s, plannedMeals: ["a", "b"] };
    expect(groceryList(s, shownMeals(s, false))).toHaveLength(1);
  });

  it("gives Undo the old words exactly", () => {
    let s = addMeal(empty(), false, "a", { name: "Dal", ingredients: ["Toor Dal"] });
    s = { ...s, groceries: [{ id: "g-toor-dal", text: "toor dal", done: true }] };
    const edited = editMeal(s, false, "a", { name: "Dal", ingredients: ["Rice"] });
    expect(first(undoEditMeal(edited, false, first(s), first(edited))).ingredients).toEqual(["Toor Dal"]);
  });

  it("does not split at a comma inside brackets, and reads its own result the same again", () => {
    const read = readIngredients("Paneer (200g, cubed)\nRice, Ghee");
    expect(read).toEqual(["Paneer (200g, cubed)", "Rice", "Ghee"]);
    expect(readIngredients(read.join("\n"))).toEqual(read);
    expect(readIngredients("Paneer (200g, cubed)")).toEqual(["Paneer (200g, cubed)"]);
  });

  it("says what would be cut off", () => {
    expect(ingredientProblem("Rice\nDal")).toBeNull();
    expect(ingredientProblem("x".repeat(41))).toMatch(/40 characters/);
    expect(ingredientProblem(Array.from({ length: 31 }, (_, i) => `x${i}`).join("\n"))).toMatch(/30 ingredients.*31/);
  });

  it("gives words that differ only in punctuation their own item, through a sync round trip", () => {
    let s = tickGrocery(tickGrocery(empty(), "Half and half"), "Half-and-half");
    expect(new Set(s.groceries.map((g) => g.id)).size).toBe(2);
    expect(fromDocs(toDocs(s), empty()).groceries.map((g) => g.text).sort()).toEqual(["Half and half", "Half-and-half"]);
    // The same id on another device, whatever is there already
    expect(tickGrocery(empty(), "Half-and-half").groceries[0].id).toBe(s.groceries[1].id);
    // An item saved with the plain id by an earlier version is not taken over
    s = { ...empty(), groceries: [{ id: "g-half-and-half", text: "Half-and-half", done: true }] };
    expect(new Set(tickGrocery(s, "Half and half").groceries.map((g) => g.id)).size).toBe(2);
  });
});
