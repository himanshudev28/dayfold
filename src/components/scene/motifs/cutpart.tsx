import React, { type CSSProperties, type ReactNode } from "react";

/* The two pieces the library, journal, settings and practice motifs are made of. */

/** A flat shape with its soft shadow: the same shape again, offset. */
export function Cut({ d, c, dx = 3, dy = 4, o = 0.2 }: { d: string; c: string; dx?: number; dy?: number; o?: number }) {
  return (
    <>
      <path d={d} transform={`translate(${dx} ${dy})`} fill="#0b1030" opacity={o} />
      <path d={d} className={c} />
    </>
  );
}

interface PartProps {
  /** Class that names the animation. */
  name: string;
  w: number;
  h: number;
  /** px from the right edge, and from the bottom (or top, for the sky). */
  right: number;
  bottom?: number;
  top?: number;
  origin?: string;
  seconds?: number;
  delay?: number;
  wide?: boolean;
  far?: boolean;
  lift?: boolean;
  children: ReactNode;
}

/** One moving element: its own small SVG in a positioned div that carries the animation. */
export function Part({ name, w, h, right, bottom, top, origin, seconds, delay, wide, far, lift, children }: PartProps) {
  const style: CSSProperties = {
    position: "absolute",
    right,
    bottom,
    top,
    width: w,
    height: h,
    transformOrigin: origin,
    animationDuration: seconds ? `${seconds}s` : undefined,
    animationDelay: delay ? `${delay}s` : undefined,
  };
  return (
    <div className={name} data-part data-wide={wide || undefined} data-far={far || undefined} data-lift={lift || undefined} style={style}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} overflow="visible" display="block">
        {children}
      </svg>
    </div>
  );
}
