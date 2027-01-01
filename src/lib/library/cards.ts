/**
 * The language cards. The demo starts with its built-in Spanish ones, which
 * become the person's own list at their first change; an account starts with
 * none. Pure.
 */
import { extrasOf, setList } from "../planner-docs";
import { SPANISH_CARDS } from "../seed";
import type { FlashcardItem, PlannerState } from "../types";

export interface CardText {
  /** The phrase in the language being learnt: the front of the card. */
  answer: string;
  /** What it means: the back. */
  prompt: string;
  hint: string;
}

export function deckOf(state: PlannerState, demo: boolean): FlashcardItem[] {
  const own = extrasOf(state).cards;
  return own.length ? own : demo ? SPANISH_CARDS : [];
}

/** The card showing. An index past the end (another device, a shorter deck) wraps round. */
export function shownOf(state: PlannerState, demo: boolean) {
  const deck = deckOf(state, demo);
  const at = Math.trunc(state.flashcardIndex);
  const index = deck.length && Number.isFinite(at) ? ((at % deck.length) + deck.length) % deck.length : 0;
  return { deck, index, card: deck[index] as FlashcardItem | undefined };
}

/* Writes the deck and keeps the same card showing, wherever it moved to */
function write(state: PlannerState, demo: boolean, deck: FlashcardItem[]): PlannerState {
  const { card, index } = shownOf(state, demo);
  const next = setList(state, "cards", deck);
  if (next === state) return state;
  const at = deck.findIndex((c) => c.id === card?.id);
  const show = at >= 0 ? at : index < deck.length ? index : 0;
  return show === next.flashcardIndex ? next : { ...next, flashcardIndex: show };
}

const clean = ({ answer, prompt, hint }: CardText) => ({
  answer: answer.trim(),
  prompt: prompt.trim(),
  hint: hint.trim(),
});

/** Adds at the end. A card needs both its sides. */
export function addCard(state: PlannerState, demo: boolean, id: string, text: CardText): PlannerState {
  const card = { id, ...clean(text) };
  const deck = deckOf(state, demo);
  if (!card.answer || !card.prompt || deck.some((c) => c.id === id)) return state;
  return write(state, demo, [...deck, card]);
}

export function editCard(state: PlannerState, demo: boolean, id: string, text: CardText): PlannerState {
  const next = clean(text);
  const deck = deckOf(state, demo);
  const old = deck.find((c) => c.id === id);
  if (!old || !next.answer || !next.prompt) return state;
  if (old.answer === next.answer && old.prompt === next.prompt && old.hint === next.hint) return state;
  return write(state, demo, deck.map((c) => (c === old ? { ...c, ...next } : c)));
}

export function deleteCard(state: PlannerState, demo: boolean, id: string): PlannerState {
  const deck = deckOf(state, demo);
  const rest = deck.filter((c) => c.id !== id);
  return rest.length === deck.length ? state : write(state, demo, rest);
}

/** Undo: the card goes back where it was, beside whatever was added since. */
export function restoreCard(state: PlannerState, demo: boolean, card: FlashcardItem, at: number): PlannerState {
  // Their own list, not `deckOf`: after the demo's last card, that is the built-in one again
  const deck = extrasOf(state).cards;
  if (deck.some((c) => c.id === card.id)) return state;
  const next = [...deck];
  next.splice(Math.min(at, next.length), 0, card);
  return write(state, demo, next);
}

export function moveCard(state: PlannerState, demo: boolean, id: string, step: -1 | 1): PlannerState {
  const deck = [...deckOf(state, demo)];
  const from = deck.findIndex((c) => c.id === id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= deck.length) return state;
  [deck[from], deck[to]] = [deck[to], deck[from]];
  return write(state, demo, deck);
}

/** "Got it" or "Again": on to the next card, with a little xp for the try. */
export function answerCard(state: PlannerState, demo: boolean, gotIt: boolean): PlannerState {
  const { deck, index } = shownOf(state, demo);
  if (!deck.length) return state;
  return { ...state, flashcardIndex: (index + 1) % deck.length, spanishXp: state.spanishXp + (gotIt ? 10 : 2) };
}
