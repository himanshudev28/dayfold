"use client";

import React from "react";
import { CloudOff, LoaderCircle } from "lucide-react";
import { usePlanner } from "@/lib/store";

/**
 * In place of every page while a signed-in person's planner is not here yet.
 * It reads nothing of the planner behind it.
 */
export function LoadingView({ onUseDevice }: { onUseDevice: () => void }) {
  const { syncStatus, syncMessage } = usePlanner();
  // No saved copy and no way to one just now; it is still retried behind this
  const stuck = syncStatus === "error" || syncStatus === "offline";
  const Icon = stuck ? CloudOff : LoaderCircle;

  return (
    <div className="flex min-h-[60dvh] items-center justify-center">
      <div className="flex w-full max-w-[420px] flex-col items-center rounded-[26px] bg-[var(--dl-surface)] p-7 text-center shadow-[var(--dl-shadow)]">
        <Icon
          aria-hidden="true"
          className={`h-8 w-8 text-[var(--dl-primary)] ${stuck ? "" : "animate-spin motion-reduce:animate-none"}`}
          strokeWidth={1.8}
        />
        <div role="status">
          <h1 className="dl-font-display mt-4 text-[27px] leading-tight text-[var(--dl-ink)]">
            {stuck ? "Your planner is not here yet" : "Loading your planner"}
          </h1>
          <p className="mt-2 text-[13.5px] text-[var(--dl-ink-2)]">
            {stuck
              ? (syncMessage ?? "Your saved planner could not be loaded.")
              : "It will appear here as soon as it arrives."}
          </p>
        </div>
        {stuck && (
          <button
            type="button"
            onClick={onUseDevice}
            className="dl-btn-primary mt-5 min-h-11 cursor-pointer rounded-full px-5 py-2.5 text-[13px] font-semibold transition-transform active:scale-[0.97]"
          >
            Use this device&apos;s planner for now
          </button>
        )}
      </div>
    </div>
  );
}
