"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Sparkles, X } from "lucide-react";
import { BUILD, CACHE_PREFIX, latestBuild, nextLook, refreshInto, workerBuild, workerFor } from "@/lib/pwa";

const FIRST_LOOK = 1500; // after the first screen has loaded
const CLOCK = 60_000; // looks only when it is due, see nextLook

/** Registers the service worker and offers "New version ready". */
export function PwaLayer() {
  const [next, setNext] = useState<ServiceWorker | null>(null);
  const [busy, setBusy] = useState(false);
  const refused = useRef<string | null>(null); // "Not now" holds for that version in this tab

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    let due = 0;
    let failures = 0;

    const look = async () => {
      if (document.hidden || !navigator.onLine || Date.now() < due) return;
      due = Infinity; // one at a time
      let messageShown = false;
      try {
        const build = await latestBuild();
        // Already current, also when a newer version was taken back: nothing to offer
        if (!build || build === BUILD) setNext(null);
        const worker = build && (await workerFor(build));
        if (build && !worker) throw new Error("The files of this version could not be stored");
        if (worker && build !== BUILD) {
          setNext(refused.current === build ? null : worker);
          messageShown = true;
        } else if (worker) {
          // This page is already the new version, so its worker can start without a word
          if (worker.state === "installed") worker.postMessage({ type: "SKIP_WAITING" });
          const files = performance
            .getEntriesByType("resource")
            .map((entry) => new URL(entry.name))
            .filter((url) => url.origin === window.location.origin)
            .map((url) => url.pathname);
          worker.postMessage({ type: "HELLO", files });
        }
        failures = 0;
      } catch {
        failures += 1;
      }
      due = Date.now() + nextLook(failures, messageShown);
    };
    // Another tab moved to a new version
    const onTakeover = () => {
      const build = workerBuild(navigator.serviceWorker.controller);
      if (!build || build === BUILD || failures > 0) return;
      if (due !== Infinity) due = 0;
      void look();
    };

    // Held while this tab is open, so its files are not removed under it
    const release = new AbortController();
    const held = new Promise<void>((resolve) => release.signal.addEventListener("abort", () => resolve()));
    navigator.locks?.request(CACHE_PREFIX + BUILD, { mode: "shared" }, () => held).catch(() => {});

    const first = setTimeout(look, FIRST_LOOK);
    const often = setInterval(look, CLOCK);
    document.addEventListener("visibilitychange", look);
    window.addEventListener("online", look);
    navigator.serviceWorker.addEventListener("controllerchange", onTakeover);
    return () => {
      release.abort();
      clearTimeout(first);
      clearInterval(often);
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("online", look);
      navigator.serviceWorker.removeEventListener("controllerchange", onTakeover);
    };
  }, []);

  return (
    // Above the bottom pop-ups (LiveToast), and on a phone clear of the add button
    <div
      className="pointer-events-none fixed bottom-[calc(224px+env(safe-area-inset-bottom))] left-4 z-30 md:bottom-[104px] md:left-28"
      role="status"
    >
      <AnimatePresence>
        {next && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 320, damping: 26 }}
            className="pointer-events-auto flex w-[290px] items-center gap-3 rounded-2xl bg-[var(--dl-surface)]/95 p-3 backdrop-blur-xl border border-[var(--dl-line)]/60"
            style={{ boxShadow: "0 20px 50px -20px rgba(14,21,48,0.45)" }}
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#7c5cff] text-white">
              <Sparkles className="h-5 w-5" />
            </span>
            <p className="min-w-0 flex-1 text-[13px] font-semibold leading-tight text-[var(--dl-ink)]">New version ready</p>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void refreshInto(next);
              }}
              className="dl-btn-ghost shrink-0 cursor-pointer rounded-full px-3 py-1.5 text-[11.5px] font-semibold"
            >
              Refresh
            </button>
            <button
              type="button"
              aria-label="Not now"
              onClick={() => {
                refused.current = workerBuild(next);
                setNext(null);
              }}
              className="-mx-1 flex h-8 w-6 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--dl-ink-3)] hover:bg-[var(--dl-surface-2)]"
            >
              <X className="h-4 w-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
