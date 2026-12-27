/** Rules for the Sticky list that need no browser: notes and to-dos kept until they are removed. */
import type { PlannerState, StickyItem } from "./types";

export const MAX_STICKY = 30;
export const MAX_STICKY_TEXT = 200;
/** Deleted items remembered, newest kept. `firestore.rules` allows more, for lists merged from several devices. */
export const MAX_REMOVED_STICKY = 200;

/** One line, no longer than allowed, and never cut through the middle of an emoji. */
export const stickyText = (text: string) =>
  text.replace(/\s+/g, " ").trim().slice(0, MAX_STICKY_TEXT).replace(/[\uD800-\uDBFF]$/, "").trimEnd();

export const stickyFull = (state: PlannerState) => (state.sticky?.length ?? 0) >= MAX_STICKY;

/** Puts a new item on top. The same state when there is no text or no room. */
export function addSticky(state: PlannerState, input: Pick<StickyItem, "id" | "text" | "kind">): PlannerState {
  const text = stickyText(input.text);
  if (!text || stickyFull(state)) return state;
  return { ...state, sticky: [{ id: input.id, text, kind: input.kind, done: false }, ...(state.sticky ?? [])] };
}

export type StickyChange = Partial<Pick<StickyItem, "text" | "kind" | "done">>;

/** An empty text keeps the old one: removing is its own button. A plain note has no tick. */
export function changeSticky(state: PlannerState, id: string, change: StickyChange): PlannerState {
  if (!state.sticky?.some((x) => x.id === id)) return state;
  return {
    ...state,
    sticky: state.sticky.map((x) => {
      if (x.id !== id) return x;
      const next = { ...x, ...change, text: stickyText(change.text ?? "") || x.text };
      return next.kind === "note" ? { ...next, done: false } : next;
    }),
  };
}

export interface RemovedSticky {
  item: StickyItem;
  at: number;
}

const remember = (ids: string[]) => [...new Set(ids)].slice(-MAX_REMOVED_STICKY);

/** Takes an item off the list and remembers that it was deleted. */
export function removeSticky(state: PlannerState, id: string): { state: PlannerState; removed: RemovedSticky } | null {
  const items = state.sticky ?? [];
  const at = items.findIndex((x) => x.id === id);
  if (at < 0) return null;
  return {
    removed: { item: items[at], at },
    state: {
      ...state,
      sticky: items.filter((x) => x.id !== id),
      removedStickyIds: remember([...(state.removedStickyIds ?? []), id]),
    },
  };
}

/** Undo: the item goes back where it was, even if the list has filled up meanwhile. */
export function restoreSticky(state: PlannerState, { item, at }: RemovedSticky): PlannerState {
  const items = [...(state.sticky ?? [])];
  if (items.some((x) => x.id === item.id)) return state;
  items.splice(Math.min(at, items.length), 0, item);
  return { ...state, sticky: items, removedStickyIds: (state.removedStickyIds ?? []).filter((x) => x !== item.id) };
}

/** A planner saved by a Dayfold from before Sticky says nothing about the list, so the one here stays. */
export const keepSticky = (saved: PlannerState, here: PlannerState): PlannerState =>
  saved.sticky === undefined && here.sticky !== undefined
    ? { ...saved, sticky: here.sticky, removedStickyIds: here.removedStickyIds }
    : saved;

/**
 * The list after a backup is restored over `current`: the backup's own, if it has
 * one. What that does not have counts as deleted, or another device would bring it
 * back.
 */
export function stickyAfterRestore(backup: PlannerState, current: PlannerState): PlannerState {
  if (backup.sticky === undefined) return keepSticky(backup, current);
  const here = new Set(backup.sticky.map((x) => x.id));
  const gone = [
    ...(backup.removedStickyIds ?? []),
    ...(current.removedStickyIds ?? []),
    ...(current.sticky ?? []).map((x) => x.id),
  ].filter((id) => !here.has(id));
  return { ...backup, removedStickyIds: remember(gone) };
}
