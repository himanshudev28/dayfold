import React from "react";

/** The label beside a rail button; the button needs `group relative`. */
export function RailTip({ children }: { children: React.ReactNode }) {
  return (
    <span aria-hidden="true" className="dl-tip">
      {children}
    </span>
  );
}
