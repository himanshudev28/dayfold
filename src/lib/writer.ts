/**
 * Turns a burst of edits into one write: `delay` after the last one, and never
 * more than `max` after the first. `flush` writes at once, for when the page or
 * the planner on screen is about to go.
 */
export function createWriter(write: () => void, delay = 300, max = 1500) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let since: number | null = null;
  const cancel = () => {
    clearTimeout(timer);
    since = null;
  };
  const run = () => {
    cancel();
    write();
  };
  return {
    schedule() {
      since ??= Date.now();
      clearTimeout(timer);
      timer = setTimeout(run, Math.max(0, Math.min(delay, since + max - Date.now())));
    },
    flush() {
      if (since !== null) run();
    },
    cancel,
    pending: () => since !== null,
  };
}
