"use client";

import React from "react";
import { Clock, Sparkles } from "lucide-react";

export interface PlanResult {
  /** Which planner and day it is about. */
  key: string;
  text: string;
  /** The part of the text that still holds after the leftovers are moved. */
  done?: string;
  undo?: () => void;
  /** Tasks that found no room, which may be moved to tomorrow. */
  noRoom?: string[];
}

/** "Plan my day" and "Running late". */
export function PlanBar({ onPlan, lateOpen, onLate, planRef, lateRef }: {
  onPlan: () => void;
  lateOpen: boolean;
  onLate: () => void;
  planRef: React.Ref<HTMLButtonElement>;
  lateRef: React.Ref<HTMLButtonElement>;
}) {
  return (
    <>
      <button ref={planRef} type="button" onClick={onPlan} className="dl-btn dl-btn-primary dl-headbtn">
        <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
        Plan my day
      </button>
      <button
        ref={lateRef}
        type="button"
        onClick={onLate}
        aria-expanded={lateOpen}
        aria-controls={lateOpen ? "running-late" : undefined}
        className="dl-btn dl-btn-ghost dl-headbtn"
      >
        <Clock aria-hidden="true" className="h-3.5 w-3.5" />
        Running late
      </button>
    </>
  );
}

/** What the last press did, in place, with what can be done about it. */
export function ResultLine({ result, onTomorrow, onUndo }: {
  result: PlanResult | null;
  onTomorrow: (ids: string[]) => void;
  onUndo: (undo: () => void) => void;
}) {
  return (
    <div className={result ? "dl-result mt-3 flex flex-wrap items-center gap-x-3 gap-y-1" : ""}>
      {/* Always there, so that what is put in it is read out */}
      <p role="status" className="text-[13px] font-semibold text-[var(--dl-ink)]">
        {result?.text}
      </p>
      {!!result?.noRoom?.length && (
        <button type="button" onClick={() => onTomorrow(result.noRoom!)} className="dl-link">
          Move to tomorrow
        </button>
      )}
      {result?.undo && (
        <button type="button" onClick={() => onUndo(result.undo!)} className="dl-link">
          Undo
        </button>
      )}
    </div>
  );
}
