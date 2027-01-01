"use client";

import React, { useState } from "react";

/** Our own cut-paper figure on a mat, for a move with no picture or one that did not arrive. */
function Figure() {
  return (
    <svg viewBox="0 0 120 120" className="h-full w-full" aria-hidden="true">
      <rect width="120" height="120" fill="var(--dl-soft-green)" />
      <path d="M22 98H98L104 106H16Z" fill="var(--dl-tone-violet)" opacity="0.75" />
      <path d="M50 95L55 66H65L72 95H65L60 76L56 95Z" transform="translate(2 3)" fill="#0b1030" opacity="0.16" />
      <path d="M50 95L55 66H65L72 95H65L60 76L56 95Z" fill="var(--dl-tone-blue)" />
      <path d="M51 68L54 44Q60 38 66 44L69 68Z" fill="var(--dl-tone-green)" />
      <path d="M54 46L34 32L37 27L58 42ZM66 46L86 32L83 27L62 42Z" fill="#c98a5c" />
      <circle cx="61" cy="31" r="10" transform="translate(1.5 2)" fill="#0b1030" opacity="0.16" />
      <circle cx="60" cy="30" r="10" fill="#c98a5c" />
      <path d="M50 30q0-13 10-13t10 13q-10-8-20 0z" fill="#3a2a30" />
    </svg>
  );
}

function Picture({ src }: { src?: string }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) return <Figure />;
  // A small file that is already sized: an image service would add nothing here
  return <img src={src} alt="" draggable={false} onError={() => setBroken(true)} className="h-full w-full object-cover" />;
}

/** Decoration: the move's name is always written beside it. */
export function MovePic({ src, className = "" }: { src?: string; className?: string }) {
  return (
    <div className={`overflow-hidden ${className}`}>
      <Picture key={src} src={src} />
    </div>
  );
}
