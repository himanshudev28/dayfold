import React from "react";
import type { TurnChore } from "@/lib/types";

export function ChoreIcon({ icon }: { icon: TurnChore["icon"] }) {
  return (
    <svg viewBox="0 0 32 32" className="h-5 w-5" aria-hidden="true">
      {icon === "car" && (
        <>
          <path d="M5 18 L 8 11 Q 9 9 11 9 L 21 9 Q 23 9 24 11 L 27 18 Z" fill="#3451e8" />
          <rect x="3" y="17" width="26" height="7" rx="3" fill="#3451e8" />
          <rect x="10" y="11" width="5" height="5" rx="1" fill="#cfe6f5" />
          <rect x="17" y="11" width="5" height="5" rx="1" fill="#cfe6f5" />
          <circle cx="9" cy="25" r="3" fill="#2b2b33" />
          <circle cx="23" cy="25" r="3" fill="#2b2b33" />
        </>
      )}
      {icon === "pan" && (
        <>
          <ellipse cx="13" cy="18" rx="10" ry="7" fill="#2b2b33" />
          <ellipse cx="13" cy="17" rx="8" ry="5" fill="#ffd25e" />
          <circle cx="13" cy="17" r="2.5" fill="#ff8a65" />
          <rect x="22" y="16" width="9" height="3" rx="1.5" fill="#3a4370" />
        </>
      )}
      {icon === "dishes" && (
        <>
          <circle cx="16" cy="17" r="11" fill="#e3f1ff" stroke="#1d8fe1" strokeWidth="2" />
          <circle cx="16" cy="17" r="6" fill="none" stroke="#1d8fe1" strokeWidth="1.5" opacity="0.5" />
          <circle cx="24" cy="8" r="3" fill="#ffffff" stroke="#5ec8ff" strokeWidth="1" />
          <circle cx="27" cy="13" r="2" fill="#ffffff" stroke="#5ec8ff" strokeWidth="1" />
        </>
      )}
      {icon === "trash" && (
        <>
          <rect x="8" y="10" width="16" height="18" rx="2" fill="#0e9f6e" />
          <rect x="6" y="7" width="20" height="4" rx="2" fill="#2fd39a" />
          <path d="M13 14 L 13 24 M 19 14 L 19 24" stroke="#ffffff" strokeWidth="1.5" opacity="0.6" />
        </>
      )}
    </svg>
  );
}
