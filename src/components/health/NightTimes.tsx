"use client";

import React, { useEffect, useRef, useState } from "react";
import { readNight, type Night } from "@/lib/health/goals";

/** Bed and wake time typed in, for when dragging the dial is not wanted. */
export function NightTimes({
  set,
  bed,
  wake,
  onSave,
}: {
  /** There are times of the person's own to start from. */
  set: boolean;
  bed: string;
  wake: string;
  onSave: (night: Night) => void;
}) {
  const [fields, setFields] = useState<{ bed: string; wake: string } | null>(null);
  const [problem, setProblem] = useState("");
  const button = useRef<HTMLButtonElement>(null);
  const first = useRef<HTMLInputElement>(null);
  const refocus = useRef(false);
  const open = fields !== null;

  useEffect(() => {
    if (open) first.current?.focus();
    else if (refocus.current) button.current?.focus();
    refocus.current = false;
  }, [open]);

  const close = () => {
    refocus.current = true;
    setFields(null);
    setProblem("");
  };

  if (!fields) {
    return (
      <div className="mt-2 flex justify-center">
        <button
          ref={button}
          type="button"
          // No built-in figures for a night nobody has set
          onClick={() => setFields(set ? { bed, wake } : { bed: "", wake: "" })}
          className="dl-btn dl-btn-ghost dl-btn-sm pointer-coarse:min-h-[44px]"
        >
          {set ? "Edit times" : "Type the times"}
        </button>
      </div>
    );
  }

  const field = (which: "bed" | "wake", label: string) => (
    <label className="block">
      <span className="dl-eyebrow">{label}</span>
      <input
        ref={which === "bed" ? first : undefined}
        type="time"
        className="dl-input mt-1 !w-[132px] pointer-coarse:!min-h-[44px]"
        value={fields[which]}
        onChange={(e) => {
          setFields({ ...fields, [which]: e.target.value });
          setProblem("");
        }}
      />
    </label>
  );

  return (
    <form
      className="mt-3 flex flex-wrap items-end justify-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const night = readNight(fields.bed, fields.wake);
        if ("problem" in night) return setProblem(night.problem);
        onSave(night);
        close();
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        close();
      }}
    >
      {field("bed", "Bedtime")}
      {field("wake", "Wake time")}
      <button type="submit" className="dl-btn dl-btn-primary dl-btn-sm pointer-coarse:min-h-[44px]">
        Save times
      </button>
      <button type="button" onClick={close} className="dl-btn dl-btn-ghost dl-btn-sm pointer-coarse:min-h-[44px]">
        Cancel
      </button>
      {problem && (
        <p role="alert" className="w-full text-center text-[12px] font-medium text-[var(--dl-coral)]">
          {problem}
        </p>
      )}
    </form>
  );
}
