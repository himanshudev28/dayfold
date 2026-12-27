"use client";

import React from "react";
import { createPortal } from "react-dom";
import { useDialog } from "@/components/shell/useDialog";

export const GHOST =
  "dl-btn-ghost inline-flex items-center justify-center gap-2 rounded-full px-4 py-2 text-[13px] font-medium cursor-pointer disabled:opacity-50";
export const PRIMARY =
  "dl-btn-primary inline-flex items-center justify-center gap-2 rounded-full px-5 py-2 text-[13px] font-semibold cursor-pointer disabled:opacity-50";

/** The app's dialog, over whatever is open (drawers included). */
export function Dialog({
  label,
  onClose,
  role = "dialog",
  view,
  children,
}: {
  label: string;
  onClose: () => void;
  role?: "dialog" | "alertdialog";
  view?: string;
  children: React.ReactNode;
}) {
  const ref = useDialog<HTMLDivElement>(true, onClose, view);
  const root = document.querySelector(".dl") ?? document.body;
  return createPortal(
    <div className="fixed inset-0 z-[105] flex items-center justify-center px-4">
      <button
        type="button"
        aria-label="Close"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 bg-[#0e1530]/45 backdrop-blur-md"
      />
      <div
        ref={ref}
        role={role}
        aria-modal="true"
        aria-label={label}
        className="relative z-10 w-full max-w-[420px] max-h-[88dvh] overflow-y-auto rounded-[26px] border border-[var(--dl-line)] bg-[var(--dl-surface)] p-6 text-[var(--dl-ink)] shadow-2xl anim-in"
      >
        <h2 className="dl-font-display text-[25px] leading-tight">{label}</h2>
        {children}
      </div>
    </div>,
    root,
  );
}
