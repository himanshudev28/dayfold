/*
 * The theme change: the new theme opens as a circle from the button that was
 * pressed (globals.css, ".dl-theming"). Transitions are held back meanwhile, so
 * no card or button is left easing from the old colours to the new.
 */
import { flushSync } from "react-dom";

/** A click as React hands it over, or nothing (keyboard shortcuts, the palette). */
export interface WipeOrigin {
  clientX?: number;
  clientY?: number;
}

let latest = 0;

export function themeWipe(apply: () => void, origin?: WipeOrigin) {
  const page = typeof document === "undefined" ? undefined : document;
  const root = page?.documentElement;
  if (!page || !root?.classList) return apply();

  const run = ++latest;
  const done = () => {
    if (run === latest) root.classList.remove("dl-theming");
  };
  root.classList.add("dl-theming");

  if (!page.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    flushSync(apply);
    // Two frames: the new colours are painted before transitions come back
    requestAnimationFrame(() => requestAnimationFrame(done));
    return;
  }

  // A click made with the keyboard has no position: the focused button stands in
  let x = origin?.clientX ?? 0;
  let y = origin?.clientY ?? 0;
  if (!x && !y) {
    const at = page.activeElement;
    const box = at && at !== page.body ? at.getBoundingClientRect() : null;
    x = box ? box.x + box.width / 2 : window.innerWidth / 2;
    y = box ? box.y + box.height / 2 : window.innerHeight / 2;
  }
  root.style.setProperty("--dl-x", `${x}px`);
  root.style.setProperty("--dl-y", `${y}px`);
  // Past the farthest corner by the width of the soft edge
  const far = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  root.style.setProperty("--dl-r-end", `${Math.ceil(far) + 110}px`);

  const wipe = page.startViewTransition(() => flushSync(apply));
  /*
   * The page takes no clicks while it is wiping: a press lands on <html>. It ends
   * the wipe and is handed to the button under the pointer when it is let go.
   */
  const release = (e: PointerEvent) => {
    window.removeEventListener("pointercancel", cancel, true);
    page.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("button, a[href]")?.click();
  };
  const cancel = () => window.removeEventListener("pointerup", release, true);
  const press = (e: PointerEvent) => {
    if (e.target !== root || e.button !== 0) return;
    wipe.skipTransition?.();
    window.addEventListener("pointerup", release, { capture: true, once: true });
    window.addEventListener("pointercancel", cancel, { capture: true, once: true });
  };
  window.addEventListener("pointerdown", press, true);
  const end = () => {
    window.removeEventListener("pointerdown", press, true);
    done();
  };
  wipe.finished.then(end, end);
}
