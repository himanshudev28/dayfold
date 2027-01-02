"use client";

import { useLayoutEffect } from "react";

/**
 * Observes `.dl-card` elements inside `main` and smoothly reveals them as they
 * enter the viewport: `opacity: 0, translateY(18px), scale(0.985)`
 * -> `opacity: 1, translateY(0), scale(1)`.
 * Cards in view when a page opens are left alone: the page's own entrance
 * (.dl-stagger) brings them in, and a second fade here made them blink.
 * A layout effect, so nothing is painted and then hidden again.
 */
export function ScrollRevealObserver({
  containerRef,
  activeView,
}: {
  containerRef: React.RefObject<HTMLElement | null>;
  activeView: string;
}) {
  useLayoutEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    // A new page starts at its top, before it is measured here
    root.scrollTo({ top: 0, behavior: "auto" });

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) return;

    const seen = new WeakSet<Element>();
    let revealIdx = 0;

    const reveal = (el: HTMLElement, delayMs = 0) => {
      if (el.dataset.dlRevealed === "1") return;
      el.dataset.dlRevealed = "1";
      el.style.transition = `opacity 0.52s cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms, transform 0.52s cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms, box-shadow 0.3s, border-color 0.3s`;
      requestAnimationFrame(() => {
        el.style.opacity = "1";
        el.style.transform = "translateY(0) scale(1)";
        // Clear inline transform/opacity after transition so hover lifts work unobstructed
        window.setTimeout(() => {
          if (el.dataset.dlRevealed === "1") {
            el.style.transition = "";
            el.style.transform = "";
            el.style.opacity = "";
          }
        }, 560 + delayMs);
      });
    };

    const io = new IntersectionObserver(
      (entries) => {
        let batch = 0;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target as HTMLElement;
          io.unobserve(el);
          reveal(el, Math.min(batch * 55, 220));
          batch += 1;
        }
      },
      {
        root,
        rootMargin: "0px 0px -28px 0px",
        threshold: 0.04,
      }
    );

    const register = (arriving: boolean) => {
      const rootRect = root.getBoundingClientRect();
      const cards = root.querySelectorAll<HTMLElement>(".dl-card");
      cards.forEach((el) => {
        if (seen.has(el) || el.dataset.dlRevealed === "1") return;
        seen.add(el);
        const r = el.getBoundingClientRect();
        // Skip small KPI pastel tiles or nested cards that shouldn't start hidden
        if (el.closest(".dl-no-reveal") || el.parentElement?.classList.contains("dl-card")) {
          return;
        }
        const alreadyInView = r.top < rootRect.bottom - 16 && r.bottom > rootRect.top;
        if (alreadyInView) {
          if (arriving) return;
          el.style.opacity = "0";
          el.style.transform = "translateY(14px) scale(0.988)";
          const delay = Math.min(revealIdx * 55, 260);
          revealIdx += 1;
          reveal(el, delay);
        } else {
          el.style.opacity = "0";
          el.style.transform = "translateY(18px) scale(0.985)";
          io.observe(el);
        }
      });
    };

    register(true);

    // Cards added later: disconnected in the commit that swaps the page, so it never sees the next one's
    const mo = new MutationObserver(() => register(false));
    mo.observe(root, { childList: true, subtree: true });

    // Safety fallback: if a user jumps rapidly, ensure visible cards always reveal
    const onScroll = () => {
      const rootRect = root.getBoundingClientRect();
      root.querySelectorAll<HTMLElement>(".dl-card").forEach((el) => {
        if (el.dataset.dlRevealed === "1" || el.style.opacity !== "0") return;
        const r = el.getBoundingClientRect();
        if (r.top < rootRect.bottom + 10) {
          io.unobserve(el);
          reveal(el, 0);
        }
      });
    };
    root.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      io.disconnect();
      mo.disconnect();
      root.removeEventListener("scroll", onScroll);
    };
  }, [containerRef, activeView]);

  return null;
}
