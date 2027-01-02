/* The shared chores and groceries lists. Planner in, planner out; null means nothing to change. */
import type { PlannerState, SharedListItem } from "../types";

export type ListName = SharedListItem["list"];

const replace = (state: PlannerState, id: string, edit: (item: SharedListItem) => SharedListItem): PlannerState | null =>
  state.sharedLists.some((i) => i.id === id)
    ? { ...state, sharedLists: state.sharedLists.map((i) => (i.id === id ? edit(i) : i)) }
    : null;

/** New items go on top, as on the card. */
export function addItem(state: PlannerState, id: string, list: ListName, text: string, assigneeId: string): PlannerState | null {
  const clean = text.trim();
  if (!clean || state.sharedLists.some((i) => i.id === id)) return null;
  return { ...state, sharedLists: [{ id, list, text: clean, assigneeId, done: false }, ...state.sharedLists] };
}

export function renameItem(state: PlannerState, id: string, text: string): PlannerState | null {
  const clean = text.trim();
  return clean ? replace(state, id, (i) => ({ ...i, text: clean })) : null;
}

export const setItemDone = (state: PlannerState, id: string, done: boolean) => replace(state, id, (i) => ({ ...i, done }));

/** Takes out every item `drop` picks. `undo` puts back only those, near where they were. */
function take(state: PlannerState, drop: (i: SharedListItem) => boolean) {
  const gone = state.sharedLists.flatMap((item, at) => (drop(item) ? [{ item, at }] : []));
  if (!gone.length) return null;
  return {
    state: { ...state, sharedLists: state.sharedLists.filter((i) => !drop(i)) },
    gone: gone.map((g) => g.item),
    undo: (s: PlannerState): PlannerState | null => {
      const list = [...s.sharedLists];
      for (const { item, at } of gone) {
        if (!list.some((i) => i.id === item.id)) list.splice(at, 0, item);
      }
      return list.length === s.sharedLists.length ? null : { ...s, sharedLists: list };
    },
  };
}

export const removeItem = (state: PlannerState, id: string) => take(state, (i) => i.id === id);

export const clearTicked = (state: PlannerState, list: ListName) => take(state, (i) => i.list === list && i.done);
