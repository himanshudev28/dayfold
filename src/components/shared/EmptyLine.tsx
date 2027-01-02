"use client";

import React from "react";

/** What an empty list shows: one line, and at most one thing to do about it. */
export function EmptyLine({
  children,
  action,
  className = "",
}: {
  children: React.ReactNode;
  action?: { label: string; onClick: () => void };
  className?: string;
}) {
  return (
    <div
      className={`flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-2xl border border-dashed border-[var(--dl-line)] bg-[var(--dl-surface-2)]/50 px-4 py-3 text-center ${className}`}
    >
      <p className="text-[13px] text-[var(--dl-ink-3)]">{children}</p>
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="dl-btn dl-btn-ghost h-8 px-3 text-[12px] font-semibold pointer-coarse:min-h-[44px]"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
