import React from "react";

interface Props {
  /** "Your three are starred on Today for Monday.", or nothing. */
  note: string;
  word: string;
  tiles: { label: string; value: string }[];
}

export function DoneScreen({ note, word, tiles }: Props) {
  return (
    <div className="review-step space-y-4">
      {note && <p className="text-[13.5px] text-[var(--dl-ink)]">{note}</p>}
      {word && (
        <p
          className="review-card mx-auto w-fit max-w-full break-words rounded-2xl px-6 py-4 text-center text-white shadow-lg"
          style={{ background: "linear-gradient(120deg, #3b58f2, #8659f5 55%, #c9458e)" }}
        >
          <span className="block text-[12px] font-semibold">Next week is</span>
          <span className="dl-font-display block text-[38px] leading-tight">{word}</span>
        </p>
      )}
      <dl className="grid grid-cols-3 gap-2">
        {tiles.map((m) => (
          <div key={m.label} className="rounded-2xl bg-[var(--dl-surface-2)] p-3">
            <dt className="text-[11.5px] font-semibold text-[var(--dl-ink-3)]">{m.label}</dt>
            <dd className="dl-font-display text-[24px] leading-tight text-[var(--dl-ink)]">{m.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
