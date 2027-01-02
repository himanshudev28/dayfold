"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * Whether the moving scenery inside `ref` should hold still: true while it is
 * scrolled off screen or the tab is hidden. Reduced motion is left to CSS.
 */
export function useMotionGate(ref: RefObject<Element | null>): boolean {
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let offScreen = false;
    const update = () => setPaused(offScreen || document.visibilityState === "hidden");
    const seen =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver((entries) => {
            offScreen = !entries[entries.length - 1].isIntersecting;
            update();
          });
    seen?.observe(el);
    document.addEventListener("visibilitychange", update);
    update();
    return () => {
      seen?.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, [ref]);

  return paused;
}
