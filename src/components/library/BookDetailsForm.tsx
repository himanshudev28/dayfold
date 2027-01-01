"use client";

import React, { useState } from "react";
import { Check } from "lucide-react";
import { COVER_TONES, type BookDetails } from "@/lib/library/details";
import type { BookItem, ToneKey } from "@/lib/types";

/** Title, author, pages and cover colour of one book, saved together. */
export function BookDetailsForm({
  book,
  tone,
  swatch,
  onSave,
  onCancel,
}: {
  book: BookItem;
  /** The colour the book wears now. */
  tone: ToneKey;
  swatch: (tone: ToneKey) => string;
  onSave: (details: BookDetails) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(book.title);
  const [author, setAuthor] = useState(book.author);
  const [pages, setPages] = useState(String(book.pages));
  const [picked, setPicked] = useState<ToneKey>();
  const shown = picked ?? tone;

  return (
    <form
      aria-label="Book details"
      className="mt-6 flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ title, author, pages: Number(pages), coverTone: picked });
      }}
    >
      <label className="block">
        <span className="dl-eyebrow">Title</span>
        <input
          autoFocus
          required
          maxLength={200}
          autoComplete="off"
          className="dl-input mt-1.5 min-h-[44px]"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label className="block">
        <span className="dl-eyebrow">Author</span>
        <input
          maxLength={200}
          autoComplete="off"
          className="dl-input mt-1.5 min-h-[44px]"
          value={author}
          onChange={(e) => setAuthor(e.target.value)}
        />
      </label>
      <label className="block">
        <span className="dl-eyebrow">Pages in the book</span>
        <input
          type="number"
          required
          min={1}
          max={100000}
          inputMode="numeric"
          className="dl-input mt-1.5 min-h-[44px]"
          value={pages}
          onChange={(e) => setPages(e.target.value)}
        />
      </label>
      <fieldset>
        <legend className="dl-eyebrow">Cover colour</legend>
        <div className="mt-1.5 flex flex-wrap gap-1">
          {COVER_TONES.map((c) => (
            <label key={c.tone} className="flex h-11 w-11 cursor-pointer items-center justify-center">
              <input
                type="radio"
                name="cover-colour"
                aria-label={c.name}
                className="peer sr-only"
                checked={shown === c.tone}
                onChange={() => setPicked(c.tone)}
              />
              <span
                className="flex h-9 w-9 items-center justify-center rounded-full text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--dl-primary)]"
                style={{ background: swatch(c.tone) }}
              >
                {shown === c.tone && <Check className="h-4 w-4 drop-shadow" />}
              </span>
            </label>
          ))}
        </div>
        <p className="mt-1 text-[12px] text-[var(--dl-ink-3)]">For the spine and for a cover without a picture.</p>
      </fieldset>
      <div className="flex gap-2">
        <button type="submit" className="dl-btn dl-btn-primary min-h-[44px] flex-1">
          Save details
        </button>
        <button type="button" onClick={onCancel} className="dl-btn dl-btn-ghost min-h-[44px]">
          Cancel
        </button>
      </div>
    </form>
  );
}
