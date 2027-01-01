import React from "react";
import { PALETTES } from "@/components/scene/palettes";

/* Our own cut-paper night for the Close the day summary. The header is cropped to
   the bottom and middle, and the postcard covers its foot: the moon, trees and
   windmill sit between x 120 and 560 and above y 215. */
const STARS = [
  [140, 128], [205, 148], [262, 96], [318, 134], [372, 84], [412, 150], [520, 142], [566, 88], [178, 72], [338, 178],
];
const ridge = (d: string, fill: string) => (
  <>
    {/* The paper's shadow, a second cut a little higher: no filter to repaint */}
    <path d={d} fill="#05081c" opacity="0.28" transform="translate(0 -5)" />
    <path d={d} fill={fill} />
  </>
);
const tree = (x: number, y: number, size: number, fill: string) => (
  <g transform={`translate(${x} ${y}) scale(${size})`}>
    <rect x="-2" y="-8" width="4" height="12" fill="#0b1030" />
    <path d="M0 -46 C 10 -34, 16 -22, 16 -14 C 16 -6, 8 -4, 0 -4 C -8 -4, -16 -6, -16 -14 C -16 -22, -10 -34, 0 -46 Z" fill={fill} />
  </g>
);

export function NightScene() {
  const { sky, hills, sunLayers } = PALETTES.night;
  const [glow, mid, core] = sunLayers;
  return (
    <svg
      aria-hidden="true"
      data-night-scene
      viewBox="0 0 680 300"
      preserveAspectRatio="xMidYMax slice"
      className="cd-night absolute inset-0 block h-full w-full"
    >
      <defs>
        <linearGradient id="cdNightSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={sky[0]} />
          <stop offset="70%" stopColor={sky[1]} />
        </linearGradient>
      </defs>
      <rect width="680" height="300" fill="url(#cdNightSky)" />
      {STARS.map(([x, y], i) => (
        <circle key={i} className="cd-star" style={{ "--i": i } as React.CSSProperties} cx={x} cy={y} r={i % 3 ? 1.6 : 2.4} fill={glow} />
      ))}
      {/* A crescent, cut from the moon's paper */}
      <g transform="translate(466 110)">
        <circle r="38" fill={core} opacity="0.16" />
        <path d="M 8 -24 A 25 25 0 1 0 24 8 A 19 19 0 0 1 8 -24 Z" fill={mid} />
      </g>
      {ridge("M-20 320 V196 Q 90 158 210 182 T 450 176 T 700 170 V320 Z", hills[0])}
      {/* The windmill on the middle ridge */}
      <g transform="translate(486 196)">
        <path d="M-12 6 L -6 -42 H 6 L 12 6 Z" fill="#0b1030" />
        <path d="M-9 -42 L 0 -53 L 9 -42 Z" fill={hills[2]} />
        <g transform="translate(0 -40)">
          <g className="cd-blades">
            {[0, 90, 180, 270].map((turn) => (
              <path key={turn} d="M-1.5 0 L -6 -36 L 2 -36 L 1.5 0 Z" fill={hills[0]} stroke={glow} strokeWidth="1" transform={`rotate(${turn + 20})`} />
            ))}
          </g>
          <circle r="3" fill={glow} />
        </g>
      </g>
      {ridge("M-20 320 V214 Q 120 186 260 208 T 520 196 T 700 204 V320 Z", hills[2])}
      {tree(162, 210, 1, hills[4])}
      {tree(188, 214, 0.72, hills[3])}
      {tree(550, 206, 0.86, hills[4])}
      {ridge("M-20 320 V236 Q 150 214 320 236 T 700 224 V320 Z", hills[3])}
      {ridge("M-20 320 V264 Q 180 246 360 264 T 700 254 V320 Z", hills[4])}
    </svg>
  );
}
