"use client";

/*
 * The cover of a book with no picture of its own: our cut paper. An inset frame,
 * one small scene picked by the book's id, and a paper hill with the title on it.
 */
import React from "react";
import type { BookItem } from "@/lib/types";

const SHADOW = { fill: "#0b1030", opacity: 0.2, transform: "translate(1.5 2.5)" } as const;
const PAPER = "#fff7e4";

/* Each is drawn around the middle of the top two thirds of a 100 x 150 cover */
const MOTIFS: React.ReactNode[] = [
  // Kite
  <g key="kite">
    <path d="M52 22 74 48 52 80 30 48Z" {...SHADOW} />
    <path d="M52 22 74 48 52 80 30 48Z" fill={PAPER} />
    <path d="M52 22 52 80 30 48Z" fill="#ffc53d" />
    <path d="M52 80c-6 8 8 8 2 16" fill="none" stroke={PAPER} strokeWidth="1.2" />
  </g>,
  // Paper boat
  <g key="boat">
    <path d="M22 60h56L66 76H34Z" {...SHADOW} />
    <path d="M50 30 66 60H34Z" fill={PAPER} />
    <path d="M22 60h56L66 76H34Z" fill="#ffe6bd" />
    <path d="M16 82q9-7 17 0t17 0 17 0 17 0" fill="none" stroke={PAPER} strokeWidth="2.5" strokeLinecap="round" />
  </g>,
  // Moon and cloud
  <g key="moon">
    <path d="M56 26a24 24 0 1 0 18 38 20 20 0 0 1-18-38Z" {...SHADOW} />
    <path d="M56 26a24 24 0 1 0 18 38 20 20 0 0 1-18-38Z" fill="#ffd978" />
    <path d="M22 78c0-8 9-11 14-6 3-10 18-10 21 0 6-3 13 0 13 6Z" fill={PAPER} />
  </g>,
  // Potted sprig
  <g key="sprig">
    <path d="M36 64h30l-4 20H40Z" {...SHADOW} />
    <path d="M51 66C50 48 40 38 28 36c2 14 10 24 23 30Z" fill="#7fd0a0" />
    <path d="M51 66c1-22 12-34 24-38 0 18-9 32-24 38Z" fill="#bfe8c8" />
    <path d="M36 64h30l-4 20H40Z" fill="#ff8a65" />
    <path d="M34 62h34v6H34Z" fill={PAPER} />
  </g>,
  // Sun over hills
  <g key="sun">
    <circle cx="50" cy="48" r="20" {...SHADOW} />
    <circle cx="50" cy="48" r="20" fill="#ffd978" />
    <path d="M10 82q18-26 34-6 20-28 46 6Z" fill={PAPER} />
  </g>,
];

const motifFor = (id: string) => {
  let n = 0;
  for (const c of id) n = (n * 17 + c.charCodeAt(0)) % 997;
  return MOTIFS[n % MOTIFS.length];
};

export function CoverArt({ book, background, className = "" }: { book: BookItem; background: string; className?: string }) {
  return (
    <div
      role="img"
      aria-label={`${book.title} cover`}
      className={`relative aspect-[2/3] w-full overflow-hidden rounded-[10px] ${className}`}
      style={{ background, containerType: "inline-size" }}
    >
      <svg viewBox="0 0 100 150" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <rect x="6" y="6" width="88" height="138" rx="5" fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="1" />
        {motifFor(book.id)}
        <path d="M0 96C18 86 34 98 52 92s32-8 48 2v56H0Z" fill="#0b1030" opacity="0.2" transform="translate(0 -3)" />
        <path d="M0 96C18 86 34 98 52 92s32-8 48 2v56H0Z" fill={PAPER} />
      </svg>
      <div
        className="absolute inset-x-[9%] top-[66%] bottom-[5%] flex flex-col items-center justify-center text-center"
        style={{ color: "#0e1530" }}
      >
        <span className="dl-display line-clamp-3 leading-[1.08] break-words" style={{ fontSize: "12.5cqw" }}>
          {book.title}
        </span>
        <span
          className="mt-[3cqw] line-clamp-1 font-bold tracking-[0.16em] uppercase opacity-70"
          style={{ fontSize: "5.5cqw" }}
        >
          {book.author}
        </span>
      </div>
    </div>
  );
}
