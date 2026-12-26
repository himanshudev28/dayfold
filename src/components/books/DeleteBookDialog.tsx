"use client";

import React from "react";
import { usePlanner } from "@/lib/store";
import type { BookItem } from "@/lib/types";
import { Dialog, GHOST, PRIMARY } from "./Dialog";

export function DeleteBookDialog({ book, onClose }: { book: BookItem; onClose: () => void }) {
  const { deleteBook } = usePlanner();
  return (
    <Dialog label="Delete this book?" role="alertdialog" onClose={onClose}>
      <p className="mt-2 break-words text-[13px] text-[var(--dl-ink-2)]">
        “{book.title}” leaves your shelf with its page, rating and notes
        {book.fileHash ? ", and its PDF is removed from this device" : ""}. You can undo this for a few seconds.
      </p>
      <div className="mt-5 flex justify-end gap-2.5">
        <button type="button" data-autofocus onClick={onClose} className={GHOST}>
          Cancel
        </button>
        <button
          type="button"
          onClick={() => {
            deleteBook(book.id);
            onClose();
          }}
          className={PRIMARY}
          style={{ background: "var(--dl-coral)", color: "var(--dl-on-tone)" }}
        >
          Delete
        </button>
      </div>
    </Dialog>
  );
}
