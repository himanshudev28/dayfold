/**
 * Which routine the Practice page shows, and how another page opens it there.
 * Kept for the visit only (sessionStorage). Nothing here is read during the
 * first render: the server and the browser both start at "yoga".
 */
import { useSyncExternalStore } from "react";
import { ROUTINES, type Routine } from "./catalog";

const KEY = "dayfold_practice_routine";
let chosen: Routine | null = null;
const listeners = new Set<() => void>();

function read(): Routine {
  if (chosen) return chosen;
  let stored: string | null = null;
  try {
    stored = window.sessionStorage.getItem(KEY);
  } catch {
    // blocked by the browser
  }
  chosen = ROUTINES.find((r) => r === stored) ?? "yoga";
  return chosen;
}

export function chooseRoutine(routine: Routine): void {
  chosen = routine;
  try {
    window.sessionStorage.setItem(KEY, routine);
  } catch {
    // kept in memory only
  }
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useRoutine = (): Routine => useSyncExternalStore(subscribe, read, () => "yoga");

/** Opens the Practice page, on this routine if one is given. */
export function openPractice(routine?: Routine): void {
  if (routine) chooseRoutine(routine);
  window.location.hash = "practice";
}
