/**
 * A context value that re-renders a component only when a field it actually
 * reads has changed, so a toast or an open modal does not redraw every view.
 */
import { useRef, useSyncExternalStore } from "react";

export function createStore<T extends object>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    /** What the server rendered with. */
    initial,
    get: () => value,
    set(next: T) {
      value = next;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

const never = () => () => {};

export function useTracked<T extends object>(store: ReturnType<typeof createStore<T>>): T {
  // Parts of the page can hydrate after the saved planner has loaded. Their first
  // render must still match the server's HTML; React then renders them again.
  const hydrated = useSyncExternalStore(never, () => true, () => false);
  const current = () => (hydrated ? store.get() : store.initial);
  const read = useRef(new Set<keyof T>());
  const seen = useRef<T>(current());
  const snapshot = () => {
    const next = store.get();
    if ([...read.current].some((key) => !Object.is(seen.current[key], next[key]))) seen.current = next;
    return seen.current;
  };
  useSyncExternalStore(store.subscribe, snapshot, () => store.initial);
  // What this render shows is what later changes are compared with
  seen.current = current();
  return new Proxy({} as T, {
    get: (_, key) => {
      read.current.add(key as keyof T);
      return current()[key as keyof T];
    },
  });
}
