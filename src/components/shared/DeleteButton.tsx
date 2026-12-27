"use client";

import React from "react";
import { Trash2 } from "lucide-react";

const sameList = (button: HTMLElement): Iterable<HTMLElement> =>
  button.closest("[data-rows]")?.querySelectorAll<HTMLElement>("[data-delete]") ?? [];

/**
 * The bin beside a row's other buttons. It goes with its row, so the focus first
 * moves to the nearest of `others`, the next one before the previous, or else to
 * `last`. One press deletes one row: a held key or a double click must not take
 * the next one along.
 */
export function DeleteButton({
  name,
  onDelete,
  last,
  others = sameList,
  small = false,
  className = "",
}: {
  name: string;
  onDelete: () => void;
  last: () => HTMLElement | null;
  others?: (button: HTMLElement) => Iterable<HTMLElement>;
  small?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      data-delete
      aria-label={`Delete ${name}`}
      title="Delete"
      onKeyDown={(e) => {
        if (e.repeat) e.preventDefault();
      }}
      onClick={(e) => {
        if (e.detail > 1) return;
        const button = e.currentTarget;
        const near = [...others(button)].filter((el) => el !== button);
        const next = near.find((el) => button.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
        (next ?? near.at(-1) ?? last())?.focus({ preventScroll: true });
        onDelete();
      }}
      className={`shrink-0 cursor-pointer rounded-md p-1 text-[var(--dl-ink-3)] hover:text-[var(--dl-coral)] ${className}`}
    >
      <Trash2 className={small ? "h-3.5 w-3.5" : "h-4 w-4"} />
    </button>
  );
}
