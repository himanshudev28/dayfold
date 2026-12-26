"use client";

import React, { useRef, useState } from "react";
import { BookOpenText, FilePlus2 } from "lucide-react";
import type { Inspected } from "@/lib/books/pdf";
import { usePlanner } from "@/lib/store";
import type { BookItem } from "@/lib/types";
import { Dialog, GHOST, PRIMARY } from "./Dialog";
import { useLocalFile } from "./useLocalFile";

/** "Read" when this device has the book's PDF; otherwise the way to add it here. */
export function BookFile({ book, onRead }: { book: BookItem; onRead: () => void }) {
  const { owner, updateBook } = usePlanner();
  const meta = useLocalFile(book.fileHash);
  // Signed in without the file: the guest planner in this browser may still have it
  const guest = useLocalFile(owner !== "guest" && meta === null ? book.fileHash : undefined, "guest");
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [other, setOther] = useState<Inspected>();

  if (!book.fileHash || meta === undefined) return null;

  const keep = async (found: Inspected) => {
    const db = await import("@/lib/books/db");
    await db.saveFile(
      { owner, hash: found.hash, size: found.size, cover: found.cover },
      new Blob([found.data], { type: "application/pdf" }),
    );
    void db.keepStorage();
    if (found.hash !== book.fileHash) {
      updateBook(book.id, {
        fileHash: found.hash,
        fileSize: found.size,
        pages: found.pages,
        currentPage: Math.min(book.currentPage, found.pages),
      });
    }
  };

  const attempt = async (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (problem) {
      setError((problem as Error).message || "That file could not be added.");
    } finally {
      setBusy(false);
    }
  };

  const pick = (file: File) =>
    attempt(async () => {
      const { inspect } = await import("@/lib/books/pdf");
      let found: Inspected;
      try {
        found = await inspect(file);
      } catch (problem) {
        // A protected copy of this very book is still this book
        if ((problem as { reason?: string }).reason !== "password") throw problem;
        const { fingerprint } = await import("@/lib/books/model");
        const data = await file.arrayBuffer();
        const hash = await fingerprint(data);
        if (hash !== book.fileHash) throw new Error("This is a different file, and it is protected. Add it as a new book.");
        found = { data, hash, size: file.size, pages: book.pages, title: book.title, author: book.author };
      }
      if (found.hash === book.fileHash) await keep(found);
      else setOther(found);
    });

  if (meta?.unreadable) {
    return <p className="w-full text-[12.5px] text-[var(--dl-ink-2)]">This browser would not open your saved PDFs.</p>;
  }
  if (meta) {
    return (
      <button type="button" onClick={onRead} className="dl-btn dl-btn-primary">
        <BookOpenText className="h-4 w-4" />
        Read
      </button>
    );
  }
  if (owner !== "guest" && guest === undefined) return null;
  if (guest && !guest.unreadable) {
    return (
      <div className="w-full">
        <p className="text-[12.5px] text-[var(--dl-ink-2)]">This PDF is still in this browser&apos;s guest planner.</p>
        <button
          type="button"
          disabled={busy}
          className="dl-btn dl-btn-ghost mt-2"
          onClick={() =>
            attempt(async () => {
              const db = await import("@/lib/books/db");
              if ((await db.copyFiles("guest", owner, [book.fileHash!])).length) {
                throw new Error("It could not be copied. This device may be out of storage.");
              }
            })
          }
        >
          <FilePlus2 className="h-4 w-4" />
          Use it here
        </button>
        {error && (
          <p role="alert" className="mt-2 text-[12.5px] font-semibold text-[var(--dl-coral)]">
            {error}
          </p>
        )}
      </div>
    );
  }
  return (
    <div className="w-full">
      <p className="text-[12.5px] text-[var(--dl-ink-2)]">This PDF is on your other device. Add it here to read.</p>
      <button type="button" disabled={busy} onClick={() => picker.current?.click()} className="dl-btn dl-btn-ghost mt-2">
        <FilePlus2 className="h-4 w-4" />
        {busy ? "Reading the file…" : "Add the PDF"}
      </button>
      <input
        ref={picker}
        type="file"
        accept="application/pdf,.pdf"
        aria-label={`PDF for ${book.title}`}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void pick(file);
        }}
      />
      {error && (
        <p role="alert" className="mt-2 text-[12.5px] font-semibold text-[var(--dl-coral)]">
          {error}
        </p>
      )}
      {other && (
        <Dialog label="This is a different file" role="alertdialog" onClose={() => setOther(undefined)}>
          <p className="mt-2 text-[13px] text-[var(--dl-ink-2)]">
            It is not the PDF “{book.title}” was added with. Use it for this book anyway? It has {other.pages} pages.
          </p>
          <div className="mt-5 flex justify-end gap-2.5">
            <button type="button" data-autofocus onClick={() => setOther(undefined)} className={GHOST}>
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => attempt(async () => {
                await keep(other);
                setOther(undefined);
              })}
              className={PRIMARY}
            >
              Use this file
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
