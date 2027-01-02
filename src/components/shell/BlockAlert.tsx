"use client";

import React, { useEffect, useRef, useState, type MutableRefObject } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Bell, X } from "lucide-react";
import { alertKey, blockAlert, SNOOZE_MIN, type Answers } from "@/lib/blockAlert";
import { toKey } from "@/lib/dates";
import { allows, useNotifyPrefs } from "@/lib/notify";
import { formatClock } from "@/lib/schedule";
import { usePlanner } from "@/lib/store";

/**
 * The card for a planned block about to start. It stays until it is answered, low
 * on the screen so no header control is under it: above the bottom bar and its
 * round buttons on a phone, above the Notes button from there up.
 */
export function BlockAlert({ hidden, showing }: { hidden: boolean; showing: MutableRefObject<string | null> }) {
  const { state, mode, setActiveView, setSelectedBlockId } = usePlanner();
  const prefs = useNotifyPrefs();
  // No clock while rendering: the server and the first render show nothing
  const [at, setAt] = useState<{ day: string; min: number } | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const up = useRef<string | null>(null);

  useEffect(() => {
    const read = () => {
      const now = new Date();
      const next = { day: toKey(now), min: now.getHours() * 60 + now.getMinutes() };
      setAt((was) => (was && was.day === next.day && was.min === next.min ? was : next));
    };
    read();
    const tick = setInterval(read, 5000);
    return () => clearInterval(tick);
  }, []);

  // Not for the planner behind a loading account, nor for a day that has passed
  const live = at && at.day === state.currentDate && mode !== "loading" && allows(prefs, "site", "block");
  const block = live ? blockAlert(state, at.min, answers, up.current) : null;
  const key = block ? alertKey(state, block) : null;
  up.current = key;
  showing.current = block?.id ?? null;

  const answer = (value: number | "answered") => setAnswers((a) => ({ ...a, [key!]: value }));
  const button =
    "min-h-11 flex-1 cursor-pointer rounded-full px-4 text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dl-primary)]";

  return (
    <div role="status">
      <AnimatePresence>
        {block && !hidden && (
          <motion.div
            key={key}
            role="group"
            aria-label="Block reminder"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10, transition: { duration: 0.15 } }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="fixed bottom-[calc(224px+env(safe-area-inset-bottom))] right-[calc(16px+env(safe-area-inset-right))] md:bottom-[calc(88px+env(safe-area-inset-bottom))] z-40 w-[min(320px,calc(100vw-32px))] rounded-2xl border border-[var(--dl-line)] bg-[var(--dl-surface)] p-3 shadow-[0_20px_50px_-20px_rgba(14,21,48,0.45)]"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f5a700] text-white">
                <Bell className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-semibold text-[var(--dl-ink)]">{block.title}</p>
                <p className="text-[12px] text-[var(--dl-ink-2)]">At {formatClock(block.startMin)}</p>
              </div>
              <button
                type="button"
                aria-label="Dismiss reminder"
                onClick={() => answer("answered")}
                className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--dl-ink-3)] hover:bg-[var(--dl-surface-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dl-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 flex gap-2">
              <button type="button" className={`dl-btn-ghost ${button}`} onClick={() => answer(at!.min + SNOOZE_MIN)}>
                Snooze {SNOOZE_MIN} min
              </button>
              <button
                type="button"
                className={`dl-btn-primary ${button}`}
                onClick={() => {
                  answer("answered");
                  setActiveView("today");
                  setSelectedBlockId(block.id);
                }}
              >
                Start
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
