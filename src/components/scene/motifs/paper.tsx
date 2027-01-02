import React, { type ReactNode } from "react";

/* The cut-paper pieces the motifs share. Everything is placed on a strip
   1200px wide and STRIP high whose bottom right is the banner's bottom right. */

export const STRIP = 180;

/** A flat shape with its shadow: the same shape again, offset. `c` is any CSS colour. */
export function Paper({ d, c, dx = 3, dy = -3 }: { d: string; c: string; dx?: number; dy?: number }) {
  return (
    <>
      <path d={d} transform={`translate(${dx} ${dy})`} fill="#0b1030" opacity="0.18" />
      <path d={d} style={{ fill: c }} />
    </>
  );
}

/** A plain flat shape, no shadow. */
export function Flat({ d, c, o }: { d: string; c: string; o?: number }) {
  return <path d={d} style={{ fill: c }} opacity={o} />;
}

/** The one still drawing of a motif. */
export function Strip({ children }: { children: ReactNode }) {
  return (
    <svg className="dl-motif-strip" width="1200" height={STRIP} viewBox={`0 0 1200 ${STRIP}`} style={{ right: 0, bottom: 0 }}>
      {children}
    </svg>
  );
}

interface MoverProps {
  className: string;
  /* Top left corner on the strip, and size */
  x: number;
  y: number;
  w: number;
  h: number;
  seconds: number;
  delay?: number;
  origin?: string;
  lift?: boolean;
  wide?: boolean;
  far?: boolean;
  children: ReactNode;
}

/** One moving piece: a positioned div that carries the animation, with its own SVG. */
export function Mover({ className, x, y, w, h, seconds, delay = 0, origin, lift, wide, far, children }: MoverProps) {
  return (
    <div
      className={className}
      data-move=""
      data-lift={lift || undefined}
      data-wide={wide || undefined}
      data-far={far || undefined}
      style={{
        right: 1200 - x - w,
        bottom: STRIP - y - h,
        width: w,
        height: h,
        transformOrigin: origin,
        animationDuration: `${seconds}s`,
        animationDelay: `${delay}s`,
      }}
    >
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} overflow="visible" display="block">
        {children}
      </svg>
    </div>
  );
}
