"use client";

import React, { useEffect, useState } from "react";
import { Wind } from "lucide-react";
import { CARD, CardHead } from "@/components/shared/Drawers";

const IN = 4;
const OUT = 6;

/** One circle that grows as you breathe in and shrinks as you breathe out. With reduced motion it counts instead. */
export function Breathing() {
  const [since, setSince] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (since === null) return;
    const count = () => setSeconds(Math.floor((Date.now() - since) / 1000));
    const every = setInterval(count, 200);
    return () => clearInterval(every);
  }, [since]);

  const on = since !== null;
  const within = seconds % (IN + OUT);
  const inhale = within < IN;
  const count = inhale ? within + 1 : within - IN + 1;

  return (
    <section className={CARD} aria-label="Breathing exercise">
      <CardHead icon={Wind} tone="sky" title="Breathe" sub={`In for ${IN}, out for ${OUT}`} />
      <div className="flex flex-1 flex-col items-center justify-center gap-4">
        <div className="relative flex h-36 w-36 items-center justify-center" aria-hidden="true">
          <span className="absolute inset-0 rounded-full border border-dashed border-[var(--dl-line-2)]" />
          <span
            className="absolute inset-0 rounded-full bg-[var(--dl-soft-sky)] motion-reduce:!transform-none motion-reduce:!transition-none"
            style={{
              transform: `scale(${on && inhale ? 1 : 0.55})`,
              transition: `transform ${on ? (inhale ? IN : OUT) : 0.3}s cubic-bezier(0.45, 0, 0.55, 1)`,
            }}
          />
        </div>
        <p className="min-h-[1.5em] text-[15px] font-semibold text-[var(--dl-ink)]">
          <span role="status">{on ? (inhale ? "Breathe in" : "Breathe out") : "Ready when you are"}</span>
          {on && <span className="hidden tabular-nums motion-reduce:inline"> {count}</span>}
        </p>
        <button
          type="button"
          onClick={() => {
            setSeconds(0);
            setSince(on ? null : Date.now());
          }}
          className="dl-btn dl-btn-ghost h-11 px-5"
        >
          {on ? "Stop" : "Start breathing"}
        </button>
      </div>
    </section>
  );
}
