/**
 * One timer for everything that shows the time. It wakes on the boundary of the
 * shortest interval anyone asked for, stops while the page is hidden, and
 * catches up the moment the page is looked at again.
 */
type Listener = () => void;

const listeners = new Map<Listener, number>();
let timer: ReturnType<typeof setTimeout> | undefined;

function schedule() {
  clearTimeout(timer);
  if (!listeners.size || document.visibilityState === "hidden") return;
  const now = Date.now();
  timer = setTimeout(fire, Math.min(...[...listeners.values()].map((every) => every - (now % every))));
}

function fire() {
  [...listeners.keys()].forEach((listener) => listener());
  schedule();
}

function wake() {
  if (document.visibilityState === "hidden") clearTimeout(timer);
  else fire();
}

const EVENTS = ["focus", "pageshow"] as const;

/** `listener` is called at each multiple of `every` ms, and when the page comes back. */
export function subscribeClock(every: number, listener: Listener): () => void {
  if (!listeners.size) {
    document.addEventListener("visibilitychange", wake);
    EVENTS.forEach((name) => window.addEventListener(name, wake));
  }
  listeners.set(listener, every);
  schedule();
  return () => {
    listeners.delete(listener);
    if (listeners.size) return schedule();
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", wake);
    EVENTS.forEach((name) => window.removeEventListener(name, wake));
  };
}
