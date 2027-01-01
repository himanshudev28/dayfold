/**
 * Plan my day, seen: each chip flies to where its block lands, and the chips that
 * stay slide into their new places. The planner is already changed when this
 * runs, so nothing depends on it; where it cannot run, everything is just there.
 */
const FLIGHT_MS = 480;
const LAND_MS = 350;
const REFLOW_MS = 300;
const STAGGER_MS = 60;
const MAX_STAGGERED = 5;

export interface ChipShot {
  id: string;
  rect: DOMRect;
  copy: HTMLElement;
}

/** The chips as they are, before the press changes anything. Null where nothing should move. */
export function shootChips(root: HTMLElement | null): ChipShot[] | null {
  if (!root || window.matchMedia("(prefers-reduced-motion: reduce)").matches || !root.animate) return null;
  return [...root.querySelectorAll<HTMLElement>("[data-chip]")].map((el) => ({
    id: el.dataset.chip!,
    rect: el.getBoundingClientRect(),
    copy: el.cloneNode(true) as HTMLElement,
  }));
}

/** Plays it, and returns what stops it. `blockIds` maps a task id to its new block's id. */
export function flyChips(root: HTMLElement, shots: ChipShot[], blockIds: Map<string, string>): () => void {
  const running: Animation[] = [];
  const ghosts: HTMLElement[] = [];
  const host = root.closest(".dl") ?? document.body;
  let n = 0;
  for (const { id, rect, copy } of shots) {
    const blockId = blockIds.get(id);
    if (!blockId) {
      const chip = root.querySelector<HTMLElement>(`[data-chip="${CSS.escape(id)}"]`);
      const now = chip?.getBoundingClientRect();
      if (chip && now && (now.left !== rect.left || now.top !== rect.top)) {
        running.push(
          chip.animate([{ transform: `translate(${rect.left - now.left}px, ${rect.top - now.top}px)` }, { transform: "none" }], {
            duration: REFLOW_MS,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          }),
        );
      }
      continue;
    }
    const block = root.querySelector(`[data-block="${CSS.escape(blockId)}"]`)?.parentElement;
    if (!block) continue;
    const to = block.getBoundingClientRect();
    const delay = Math.min(n++, MAX_STAGGERED) * STAGGER_MS;
    copy.setAttribute("aria-hidden", "true");
    copy.removeAttribute("data-chip");
    copy.inert = true;
    copy.classList.add("dl-ghost");
    Object.assign(copy.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
    host.appendChild(copy);
    ghosts.push(copy);
    const flight = copy.animate(
      [
        { transform: "none", opacity: 1 },
        { transform: `translate(${(to.left - rect.left) * 0.5}px, ${(to.top - rect.top) * 0.5}px) rotate(-4deg)`, opacity: 1, offset: 0.5 },
        { transform: `translate(${to.left - rect.left}px, ${to.top - rect.top}px) rotate(0deg)`, opacity: 0 },
      ],
      { duration: FLIGHT_MS, delay, easing: "cubic-bezier(0.45, 0.05, 0.25, 1)", fill: "both" },
    );
    flight.onfinish = () => copy.remove();
    running.push(
      flight,
      block.animate([{ opacity: 0, transform: "scale(0.97)" }, { opacity: 1, transform: "scale(1)" }], {
        duration: LAND_MS,
        delay: delay + FLIGHT_MS * 0.85,
        easing: "cubic-bezier(0.34, 1.4, 0.64, 1)",
        fill: "backwards",
      }),
    );
  }
  return () => {
    running.forEach((a) => a.cancel());
    ghosts.forEach((g) => g.remove());
  };
}
