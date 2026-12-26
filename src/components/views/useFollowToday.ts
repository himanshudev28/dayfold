import { useState } from "react";

/**
 * A selected date that starts on today and, when today changes (midnight or
 * first load), moves with it only if it was still sitting on the old today.
 */
export function useFollowToday(todayKey: string) {
  const [seen, setSeen] = useState(todayKey);
  const [value, setValue] = useState(todayKey);
  if (seen !== todayKey) {
    setSeen(todayKey);
    if (value === seen) setValue(todayKey);
  }
  return [value, setValue] as const;
}
