/**
 * Meal ideas and the grocery list made from them. Pure: a planner in, a planner
 * out (the same one when nothing changes), for the store's `change`.
 *
 * The person's own meals are `lists.meals` in data/extras. The demo shows the
 * built-in ones until a visitor changes the list, which copies them first; an
 * account never shows them. `plannedMeals` holds the ids of the tapped meals.
 */
import type { Meal } from "../extras";
import { extrasOf, setList } from "../planner-docs";
import { cut, keptDoc } from "../prefs";
import type { PlannerState } from "../types";

export const BUILT_IN_MEALS: (Meal & { day: string })[] = [
  { id: "mon", day: "Mon", name: "Poha", ingredients: ["Poha", "Onions", "Peanuts", "Curry leaves", "Green chillies"] },
  { id: "tue", day: "Tue", name: "Dal and rice", ingredients: ["Toor dal", "Rice", "Tomatoes", "Ghee"] },
  { id: "wed", day: "Wed", name: "Rajma chawal", ingredients: ["Rajma", "Basmati rice", "Onions", "Tomatoes", "Ginger"] },
  { id: "thu", day: "Thu", name: "Paneer bhurji wraps", ingredients: ["Paneer", "Atta", "Capsicum", "Onions", "Tomatoes"] },
  { id: "fri", day: "Fri", name: "Vegetable pulao", ingredients: ["Basmati rice", "Carrots", "Beans", "Peas", "Ghee"] },
  { id: "sat", day: "Sat", name: "Dosa with chutney", ingredients: ["Dosa batter", "Coconut", "Green chillies", "Curry leaves"] },
  { id: "sun", day: "Sun", name: "Khichdi", ingredients: ["Rice", "Moong dal", "Ghee", "Ginger"] },
];

export const MEAL_NAME_MAX = 60;
export const INGREDIENT_MAX = 40;
export const INGREDIENTS_MAX = 30;
export const MEALS_MAX = 50;

/** What the meal form hands over. */
export interface MealFields {
  name: string;
  ingredients: string[];
}

/** The list was changed at least once, so it is the person's own, even when empty. */
const hasOwnList = (state: PlannerState) => keptDoc(state.extras).lists.meals !== undefined;

const builtIn = (): Meal[] => BUILT_IN_MEALS.map(({ id, name, ingredients }) => ({ id, name, ingredients: [...ingredients] }));

export function shownMeals(state: PlannerState, demo: boolean): Meal[] {
  return demo && !hasOwnList(state) ? builtIn() : extrasOf(state).meals;
}

const key = (text: string) => text.toLowerCase();

/** Every ingredient already spelt somewhere, so that "onions" and "Onions" stay one thing to buy. */
const spellings = (state: PlannerState, demo: boolean) =>
  new Map(
    // The meals come last, so their spelling wins over an older ticked item's
    [...state.groceries.map((g) => g.text), ...shownMeals(state, demo).flatMap((m) => m.ingredients)].map((t) => [key(t), t]),
  );

/** A comma inside brackets belongs to its ingredient. */
const parts = (text: string) => {
  const found = new Map<string, string>();
  for (const part of text.split(/\n|,(?![^()\n]*\))/)) {
    const clean = part.trim().replace(/\s+/g, " ");
    if (clean && !found.has(key(clean))) found.set(key(clean), clean);
  }
  return [...found.values()];
};

/** One ingredient on a line, or with commas between them. Blanks and repeats are dropped. */
export function readIngredients(text: string): string[] {
  return parts(text)
    .map((t) => cut(t, INGREDIENT_MAX).trim())
    .slice(0, INGREDIENTS_MAX);
}

/** What `readIngredients` would leave out, to be said in the form instead. */
export function ingredientProblem(text: string): string | null {
  const all = parts(text);
  const long = all.find((t) => cut(t, INGREDIENT_MAX) !== t);
  if (long) return `Keep each ingredient to ${INGREDIENT_MAX} characters. "${cut(long, 20)}…" is longer.`;
  return all.length > INGREDIENTS_MAX ? `A meal can have ${INGREDIENTS_MAX} ingredients. This has ${all.length}.` : null;
}

const cleanName = (name: string) => cut(name.trim().replace(/\s+/g, " "), MEAL_NAME_MAX).trim();

/** `own` are the edited meal's words so far: what is typed over one of those is meant. */
function fields(state: PlannerState, demo: boolean, input: MealFields, own: string[] = []): MealFields | null {
  const name = cleanName(input.name);
  if (!name) return null;
  const known = spellings(state, demo);
  const had = new Set(own.map(key));
  return {
    name,
    ingredients: readIngredients(input.ingredients.join("\n")).map((t) => (had.has(key(t)) ? t : known.get(key(t)) ?? t)),
  };
}

const withList = (state: PlannerState, list: Meal[]) => setList(state, "meals", list);

export function addMeal(state: PlannerState, demo: boolean, id: string, input: MealFields): PlannerState {
  const meals = shownMeals(state, demo);
  const clean = fields(state, demo, input);
  if (!clean || meals.length >= MEALS_MAX || meals.some((m) => m.id === id)) return state;
  return withList(state, [...meals, { id, ...clean }]);
}

export function editMeal(state: PlannerState, demo: boolean, id: string, input: MealFields): PlannerState {
  const meals = shownMeals(state, demo);
  const old = meals.find((m) => m.id === id);
  const clean = old && fields(state, demo, input, old.ingredients);
  if (!old || !clean || same(old, clean)) return state;
  return withList(state, meals.map((m) => (m.id === id ? { id, ...clean } : m)));
}

const same = (a: MealFields, b: MealFields) => a.name === b.name && a.ingredients.join("\n") === b.ingredients.join("\n");

/** One place earlier (-1) or later (1). */
export function moveMeal(state: PlannerState, demo: boolean, id: string, by: -1 | 1): PlannerState {
  const meals = [...shownMeals(state, demo)];
  const from = meals.findIndex((m) => m.id === id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= meals.length) return state;
  [meals[from], meals[to]] = [meals[to], meals[from]];
  return withList(state, meals);
}

export function removeMeal(state: PlannerState, demo: boolean, id: string): PlannerState {
  const meals = shownMeals(state, demo);
  if (!meals.some((m) => m.id === id)) return state;
  const next = withList(state, meals.filter((m) => m.id !== id));
  return next.plannedMeals.includes(id) ? { ...next, plannedMeals: next.plannedMeals.filter((x) => x !== id) } : next;
}

/* Undo. Each takes back only what its action did, on the planner as it is by then. */

export const undoAddMeal = (state: PlannerState, demo: boolean, id: string) => removeMeal(state, demo, id);

/** Puts the old words back, unless they were changed again since. */
export function undoEditMeal(state: PlannerState, demo: boolean, before: Meal, after: Meal): PlannerState {
  const now = shownMeals(state, demo).find((m) => m.id === before.id);
  if (!now || !same(now, after)) return state;
  return withList(state, shownMeals(state, demo).map((m) => (m.id === before.id ? before : m)));
}

export function undoRemoveMeal(state: PlannerState, demo: boolean, meal: Meal, at: number, planned: boolean): PlannerState {
  const meals = shownMeals(state, demo);
  if (meals.some((m) => m.id === meal.id)) return state;
  const next = withList(state, [...meals.slice(0, at), meal, ...meals.slice(at)]);
  return planned && !next.plannedMeals.includes(meal.id) ? { ...next, plannedMeals: [...next.plannedMeals, meal.id] } : next;
}

/** What the tapped meals need, in order, with what is already in the basket. */
export function groceryList(state: PlannerState, meals: Meal[]): { text: string; done: boolean }[] {
  const needed = new Map<string, string>();
  for (const t of meals.filter((m) => state.plannedMeals.includes(m.id)).flatMap((m) => m.ingredients)) {
    if (!needed.has(key(t))) needed.set(key(t), t);
  }
  // An ingredient has no saved item until it is first ticked
  return [...needed.values()]
    .sort((a, b) => a.localeCompare(b))
    .map((text) => ({ text, done: state.groceries.some((g) => key(g.text) === key(text) && g.done) }));
}

const hash = (text: string) => [...text].reduce((h, c) => (Math.imul(h, 31) + c.codePointAt(0)!) >>> 0, 7).toString(36);

/**
 * Ticks an ingredient. A new item is named after it, so two devices make the
 * same one; letters of every script are kept, or two Hindi words would share an id.
 * Words with punctuation carry a hash, so "Half-and-half" is not "Half and half".
 */
export function tickGrocery(state: PlannerState, text: string): PlannerState {
  const word = key(text);
  const mine = state.groceries.filter((g) => key(g.text) === word);
  if (mine.length) {
    const done = !mine.some((g) => g.done);
    return { ...state, groceries: state.groceries.map((g) => (key(g.text) === word ? { ...g, done } : g)) };
  }
  const slug = word.replace(/[^\p{L}\p{M}\p{N}_]+/gu, "-");
  let id = slug.replace(/-/g, " ") === word ? `g-${slug}` : `g-${slug}-${hash(word)}`;
  // An item saved by an earlier version may hold the id for other words
  if (state.groceries.some((g) => g.id === id)) id = `${id}-${hash(word)}`;
  return { ...state, groceries: [...state.groceries, { id, text, done: true }] };
}
