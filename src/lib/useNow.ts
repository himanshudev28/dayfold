import { useCallback, useMemo, useSyncExternalStore } from "react";
import { subscribeClock } from "./clock";
import { fromKey } from "./dates";
import { SEED_ANCHOR } from "./seed";

/* The server and the first client render must agree; the real time follows */
const FIXED = fromKey(SEED_ANCHOR);
FIXED.setHours(9, 54, 42);
const fixed = () => FIXED.getTime();

/** The time, rounded down to `everyMs`, re-rendering only when that changes. */
export function useNow(everyMs: number): Date {
  const subscribe = useCallback((listener: () => void) => subscribeClock(everyMs, listener), [everyMs]);
  const time = useSyncExternalStore(subscribe, () => Math.floor(Date.now() / everyMs) * everyMs, fixed);
  return useMemo(() => new Date(time), [time]);
}
