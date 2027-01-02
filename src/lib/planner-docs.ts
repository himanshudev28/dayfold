/**
 * The choices and extras as a planner holds them (data/prefs and data/extras),
 * for use with the store's `change`. Pure: each setter returns a new planner,
 * or the same one when there is nothing to write.
 *
 * Neither document exists until something is set, and once there it is never
 * taken away: the server refuses a write that empties one (see firestore.rules).
 */
import { addPages, readExtras, writeChoices, writeList, type Extras, type ExtrasChoices, type ExtrasLists } from "./extras";
import { readPrefs, writePrefs, type KeptDoc, type Prefs } from "./prefs";
import { SPANISH_CARDS } from "./seed";
import type { FlashcardItem, PlannerState } from "./types";

export const prefsOf = (state: Pick<PlannerState, "prefs">): Prefs => readPrefs(state.prefs);
export const extrasOf = (state: Pick<PlannerState, "extras">): Extras => readExtras(state.extras);

const blank = (doc: KeptDoc) => !Object.keys(doc.set).length && !Object.keys(doc.lists).length;

/* A first write that would say nothing makes no document */
function put(state: PlannerState, name: "prefs" | "extras", doc: KeptDoc): PlannerState {
  if (!state[name] && blank(doc)) return state;
  return JSON.stringify(state[name]) === JSON.stringify(doc) ? state : { ...state, [name]: doc };
}

/** `undefined` takes a choice back. A call is a person's choice, so a default they pick is kept too. */
export function setPref<K extends keyof Prefs>(state: PlannerState, key: K, value: Prefs[K] | undefined): PlannerState {
  return put(state, "prefs", writePrefs(state.prefs, { [key]: value }));
}

export function setExtra<K extends keyof ExtrasChoices>(state: PlannerState, key: K, value: ExtrasChoices[K]): PlannerState {
  return put(state, "extras", writeChoices(state.extras, { [key]: value }));
}

export function setList<K extends keyof ExtrasLists>(state: PlannerState, name: K, list: ExtrasLists[K]): PlannerState {
  if (!state.extras && !list.length) return state;
  const next = put(state, "extras", writeList(state.extras, name, list));
  if (name !== "cards" || next === state) return next;
  // A changed deck may end before the card that was showing
  const { index } = shownCard(next);
  return index === next.flashcardIndex ? next : { ...next, flashcardIndex: index };
}

/**
 * The deck in use (the person's own cards, or the built-in ones) and the card
 * showing. Read the card through this: a restore or another device can leave
 * `flashcardIndex` past the end of the deck.
 */
export function shownCard(state: Pick<PlannerState, "extras" | "flashcardIndex">) {
  const own = extrasOf(state).cards;
  const deck: FlashcardItem[] = own.length ? own : SPANISH_CARDS;
  const index = state.flashcardIndex % deck.length;
  return { deck, index, card: deck[index] };
}

const wholePages = (pages: number) => (Number.isFinite(pages) ? Math.max(0, Math.round(pages)) : 0);

export function addPagesRead(state: PlannerState, dateKey: string, pages: number): PlannerState {
  const count = wholePages(pages);
  if (!count) return state;
  const doc = addPages(state.extras, dateKey, count);
  // A date that is not one leaves nothing to write
  return doc.set.pagesRead === undefined ? state : put(state, "extras", doc);
}

/** Takes back what `addPagesRead` added with the same arguments, and nothing added since. */
export function removePagesRead(state: PlannerState, dateKey: string, pages: number): PlannerState {
  const count = wholePages(pages);
  if (!count || !state.extras) return state;
  const doc = addPages(state.extras, dateKey, -count);
  const left = doc.set.pagesRead;
  if (left && !Object.keys(left).length) delete doc.set.pagesRead;
  return put(state, "extras", doc);
}

/**
 * A planner saved by a Dayfold that does not know these documents, a new one
 * after Reset, or a restored backup says nothing about them, so the ones here stay.
 */
export function keepDocs<T extends Pick<PlannerState, "prefs" | "extras">>(
  saved: T,
  here: Pick<PlannerState, "prefs" | "extras">,
): T {
  const prefs = saved.prefs ?? here.prefs;
  const extras = saved.extras ?? here.extras;
  if (prefs === saved.prefs && extras === saved.extras) return saved;
  return { ...saved, ...(prefs && { prefs }), ...(extras && { extras }) };
}
