/** Whether Dayfold makes its little sounds. This device only, never synced. */
import { useSyncExternalStore } from "react";

export const SOUNDS_KEY = "dayfold_sounds";
const listeners = new Set<() => void>();
/* Used when storage is blocked: the choice then lasts until the page closes */
let fallback = true;

export function soundsOn(): boolean {
  try {
    return window.localStorage.getItem(SOUNDS_KEY) !== "off";
  } catch {
    return fallback;
  }
}

export function setSounds(on: boolean) {
  fallback = on;
  try {
    if (on) window.localStorage.removeItem(SOUNDS_KEY);
    else window.localStorage.setItem(SOUNDS_KEY, "off");
  } catch {
    // blocked: `fallback` has it
  }
  listeners.forEach((l) => l());
}

function watch(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}
export const useSounds = () => useSyncExternalStore(watch, soundsOn, () => true);
