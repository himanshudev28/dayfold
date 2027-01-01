"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown } from "lucide-react";
import { ROUTINES, type Routine } from "@/lib/practice/catalog";
import { ROUTINE_NAME } from "@/lib/practice/routines";

/** The banner's dropdown: a listbox with arrows, Home, End, Enter and Escape. */
export function RoutinePicker({ value, onChange }: { value: Routine; onChange: (r: Routine) => void }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();

  useEffect(() => {
    if (open) list.current?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  const show = (from: number = ROUTINES.indexOf(value)) => {
    setAt(from);
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
  };
  const pick = (r: Routine) => {
    onChange(r);
    close();
  };

  const onListKey = (e: React.KeyboardEvent) => {
    const last = ROUTINES.length - 1;
    const to = { ArrowDown: Math.min(last, at + 1), ArrowUp: Math.max(0, at - 1), Home: 0, End: last }[e.key];
    if (to !== undefined) setAt(to);
    else if (e.key === "Enter" || e.key === " ") pick(ROUTINES[at]);
    else if (e.key === "Escape") close();
    else if (e.key === "Tab") return close();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`Routine: ${ROUTINE_NAME[value]}`}
        className="dl-scene-glass"
        onClick={() => (open ? close() : show())}
        onKeyDown={(e) => {
          if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
          e.preventDefault();
          show();
        }}
      >
        {ROUTINE_NAME[value]}
        <ChevronDown className="h-4 w-4" aria-hidden="true" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul
            ref={list}
            id={id}
            role="listbox"
            tabIndex={-1}
            aria-label="Routine"
            aria-activedescendant={`${id}-${ROUTINES[at]}`}
            onKeyDown={onListKey}
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1, transition: { duration: 0.16, ease: [0.23, 1, 0.32, 1] } }}
            exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.1 } }}
            style={{ originX: 0, originY: 0 }}
            className="dl-practice-list absolute left-0 top-[calc(100%+6px)] z-30 w-52 rounded-2xl border border-[var(--dl-line)] bg-[var(--dl-surface)] p-1.5 text-[var(--dl-ink)] shadow-xl"
          >
            {ROUTINES.map((r, i) => (
              <li
                key={r}
                id={`${id}-${r}`}
                role="option"
                aria-selected={r === value}
                onPointerMove={() => setAt(i)}
                onClick={() => pick(r)}
                className={`flex min-h-[44px] cursor-pointer items-center justify-between gap-2 rounded-xl px-3 text-[14px] font-semibold ${
                  i === at ? "bg-[var(--dl-surface-2)]" : ""
                }`}
              >
                {ROUTINE_NAME[r]}
                {r === value && <Check className="h-4 w-4 text-[var(--dl-primary)]" aria-hidden="true" />}
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
