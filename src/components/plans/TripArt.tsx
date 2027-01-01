/**
 * The drawings on the trip postcards: our own cut-paper scenes, flat layers with
 * no outlines. `variant` (0 to 2) changes the light and small things, so two
 * trips with the same picture are told apart.
 */
import React from "react";
import type { TripPicture } from "@/lib/plans/trips";

const SKIES: Record<TripPicture, [string, string][]> = {
  beach: [["#ffb49a", "#ffe2a8"], ["#7fd0f5", "#e4f7ff"], ["#b9a4f0", "#ffd3c4"]],
  hills: [["#a8f0c8", "#eafcf2"], ["#ffcf9e", "#fff0d4"], ["#a9cdf7", "#e9f3ff"]],
  city: [["#ff99cc", "#ffdbf0"], ["#8fa6f0", "#dbe4ff"], ["#ffb37a", "#ffe6c7"]],
  race: [["#ffd08a", "#fff1d0"], ["#9fd8ef", "#e6f8ff"], ["#f7a8b8", "#ffe3e8"]],
  event: [["#4b3f8f", "#b07ac4"], ["#233b78", "#6f8fd0"], ["#6b2f66", "#e08a9c"]],
};

/** A hump of sea from edge to edge, wider than the card so it can drift without showing an end. */
const wave = (y: number) =>
  `M-40 ${y} Q 0 ${y - 9} 40 ${y} T 120 ${y} T 200 ${y} T 280 ${y} T 360 ${y} V280 H-40 Z`;

function Beach({ v }: { v: number }) {
  return (
    <>
      <circle cx={[290, 58, 210][v]} cy={[145, 98, 122][v]} r="34" fill="#ffd86e" />
      <path d="M0 158 L70 128 L130 152 L200 140 L320 158 Z" fill="#7cc4c9" opacity="0.6" />
      <rect y="152" width="320" height="128" fill={["#4aaee5", "#35b7c4", "#6c9be8"][v]} />
      <path className="anim-wave" d={wave(178)} fill={["#2e88d4", "#1f97a8", "#4f79cf"][v]} />
      <path className="anim-wave" style={{ animationDelay: "-2s" }} d={wave(202)} fill="#fff" opacity="0.28" />
      <path d="M0 226 Q 120 198 320 236 V280 H0 Z" fill="#f7d68d" />
      {v === 1 ? (
        <g>
          <path d="M60 246 L96 236 L112 250 L76 262 Z" fill="#e5486a" />
          <path d="M122 214 Q 150 186 178 214 Z" fill="#ff8f5c" />
          <path d="M148 214 h4 l6 34 h-4 Z" fill="#6d4c36" />
        </g>
      ) : (
        <g>
          <path d="M238 160 V126 L262 156 Z" fill="#fff" />
          <path d="M235 160 V136 L220 156 Z" fill="#ffe2d0" />
          <path d="M216 161 h48 l-9 9 h-30 Z" fill="#3a4a7a" />
        </g>
      )}
      <g transform={`translate(${[108, 214, 10][v]} 0)`}>
        <g className="anim-sway">
          <path d="M32 232 Q 50 160 38 94 L45 94 Q 60 165 42 232 Z" fill="#8a6042" />
          <path d="M41 96 Q 12 76 -8 112 Q 16 98 41 104 Z" fill="#18995a" />
          <path d="M41 96 Q 66 62 100 88 Q 70 86 43 104 Z" fill="#2fbd74" />
          <path d="M41 96 Q 80 92 90 130 Q 68 108 40 106 Z" fill="#12804a" />
          <path d="M41 96 Q 22 62 2 66 Q 24 76 36 102 Z" fill="#25a968" />
          <circle cx="36" cy="102" r="5" fill="#8a5a2e" />
          <circle cx="47" cy="104" r="5" fill="#a06a36" />
        </g>
      </g>
    </>
  );
}

function Hills({ v }: { v: number }) {
  return (
    <>
      <circle cx={[66, 250, 160][v]} cy="96" r="24" fill="#fff3b8" />
      <path d="M-10 190 L80 96 L150 168 L228 82 L330 190 Z" fill="#7fa9b8" />
      <path d="M80 96 L62 115 L76 112 L86 122 L98 115 Z" fill="#fff" />
      <path d="M228 82 L207 103 L222 100 L233 111 L248 102 Z" fill="#fff" />
      <path d="M0 186 Q 90 130 190 176 T 320 160 V280 H0 Z" fill="#5fae6a" />
      <path d="M0 224 Q 130 180 320 232 V280 H0 Z" fill="#3f8f55" />
      <path d="M150 280 C 120 244 214 232 178 204 L 186 204 C 250 232 166 246 214 280 Z" fill="#f1dcae" />
      {[[42, 196], [68, 214], [272, 200], [296, 222]].map(([x, y]) => (
        <g key={x}>
          <path d={`M${x} ${y - 30} L${x + 13} ${y} H${x - 13} Z`} fill="#226b43" />
          <rect x={x - 2} y={y} width="4" height="7" fill="#6d4c36" />
        </g>
      ))}
    </>
  );
}

const TOWERS = [
  [14, 150, 34], [54, 112, 30], [90, 162, 38], [134, 96, 28], [168, 138, 44], [218, 120, 30], [254, 156, 52],
] as const;

function City({ v }: { v: number }) {
  return (
    <>
      <circle cx={[258, 60, 180][v]} cy="92" r="26" fill="#fff0c2" />
      <path d="M0 190 V150 h30 v-22 h34 v40 h40 v-30 h26 v24 h60 v-44 h36 v34 h44 v-18 h50 v56 Z" fill="#8b7fc4" opacity="0.55" />
      {TOWERS.map(([x, y, w], i) => (
        <g key={x}>
          <rect x={x} y={y} width={w} height={230 - y} fill={i % 2 ? "#4a4f8c" : "#5e63a8"} />
          <rect x={x + w * 0.62} y={y} width={w * 0.38} height={230 - y} fill="#0e1530" opacity="0.18" />
          {[0, 1, 2].map((row) => (
            <rect key={row} x={x + 6} y={y + 10 + row * 18} width="7" height="9" rx="1.5" fill="#ffd86e" opacity={(row + i + v) % 3 ? 0.95 : 0.25} />
          ))}
        </g>
      ))}
      <path d="M134 96 L148 74 L162 96 Z" fill="#ff8fa6" />
      <rect y="228" width="320" height="52" fill="#2f3766" />
      <path d="M0 250 h320 v30 h-320 Z" fill="#252c55" />
      {[24, 96, 168, 240].map((x) => (
        <rect key={x} x={x} y="262" width="34" height="4" rx="2" fill="#f1e6c0" />
      ))}
      {[40, 196, 292].map((x) => (
        <g key={x}>
          <rect x={x - 2} y="214" width="4" height="24" fill="#6d4c36" />
          <circle cx={x} cy="208" r="13" fill="#2fbd74" />
        </g>
      ))}
    </>
  );
}

function Race({ v }: { v: number }) {
  const shirts = [["#e5486a", "#3451e8", "#ffb020"], ["#7c5cff", "#0e9f6e", "#e5486a"], ["#1d8fe1", "#e0559b", "#0e9f6e"]][v];
  return (
    <>
      <path d="M0 168 Q 90 122 170 158 T 320 146 V280 H0 Z" fill="#7cc06a" />
      <path d="M0 196 Q 160 168 320 196 V280 H0 Z" fill="#5aa553" />
      <path d="M96 280 L178 172 L206 172 L292 280 Z" fill="#d6845c" />
      <path d="M190 180 L186 280 h10 L193 180 Z" fill="#fff" opacity="0.7" />
      <rect x="140" y="100" width="8" height="88" rx="3" fill="#4f5c78" />
      <rect x="236" y="100" width="8" height="88" rx="3" fill="#4f5c78" />
      <rect x="132" y="96" width="120" height="28" rx="6" fill="#0e1530" />
      {Array.from({ length: 12 }, (_, i) => (
        <g key={i}>
          <rect x={132 + i * 10} y="124" width="5" height="5" fill="#0e1530" />
          <rect x={137 + i * 10} y="129" width="5" height="5" fill="#0e1530" />
        </g>
      ))}
      <text x="192" y="115" textAnchor="middle" fontSize="13" fontWeight="800" letterSpacing="2" fill="#fff">
        FINISH
      </text>
      {([[126, 192], [190, 176], [242, 198]] as const).map(([x, y], i) => (
        <g key={x} transform={`translate(${x} ${y})`}>
          <path d="M-2 10 L-14 28 L-8 30 L3 16 L10 30 L16 27 L7 8 Z" fill="#2b2f4a" />
          <path d="M-8 -8 Q 2 -14 9 -6 L7 12 L-6 10 Z" fill={shirts[i]} />
          <path d="M-7 -5 L-18 3 L-15 7 L-5 1 Z M8 -5 L17 -12 L19 -8 L9 1 Z" fill="#e8b48f" />
          <circle cx="3" cy="-18" r="7" fill="#e8b48f" />
          <path d="M-4 -20 Q 3 -30 10 -21 Z" fill="#2b1d16" />
        </g>
      ))}
    </>
  );
}

function Event({ v }: { v: number }) {
  const flags = ["#ffd25e", "#ff8fa6", "#5ec8ff", "#2fd39a"];
  return (
    <>
      {[[34, 70], [92, 122], [196, 66], [286, 118], [252, 54], [60, 150]].map(([x, y]) => (
        <circle key={x} className="anim-twinkle" cx={x} cy={y} r="2.5" fill="#fff" />
      ))}
      <path d="M-4 62 Q 160 128 324 58 L324 63 Q 160 133 -4 67 Z" fill="#fff" opacity="0.7" />
      {Array.from({ length: 11 }, (_, i) => {
        const x = 12 + i * 29;
        const t = (x + 4) / 328;
        const y = 64 * (1 - t) ** 2 + 130 * 2 * t * (1 - t) + 60 * t * t;
        return <path key={i} d={`M${x} ${y} h18 l-9 20 Z`} fill={flags[(i + v) % 4]} />;
      })}
      <path d="M0 232 Q 160 204 320 232 V280 H0 Z" fill="#2c2552" />
      <path d="M52 230 L160 132 L268 230 Z" fill={["#f6efe2", "#ffe0d2", "#e7f0ff"][v]} />
      <path d="M160 132 L196 230 H124 Z" fill={["#e5486a", "#7c5cff", "#0e9f6e"][v]} />
      <path d="M160 176 L182 230 H138 Z" fill="#ffd86e" />
      <path d="M158 132 h4 v-24 h-4 Z" fill="#fff" />
      <path d="M162 108 L186 115 L162 122 Z" fill="#ffd25e" />
    </>
  );
}

const SCENES: Record<TripPicture, (props: { v: number }) => React.ReactElement> = {
  beach: Beach, hills: Hills, city: City, race: Race, event: Event,
};

export function TripArt({ picture, variant, id }: { picture: TripPicture; variant: number; id: string }) {
  const Scene = SCENES[picture];
  const [top, bottom] = SKIES[picture][variant];
  const sky = `sky-${id.replace(/[^\w-]/g, "")}`;
  return (
    <svg viewBox="0 0 320 280" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden="true">
      <defs>
        <linearGradient id={sky} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={top} />
          <stop offset="75%" stopColor={bottom} />
        </linearGradient>
      </defs>
      <rect width="320" height="280" fill={`url(#${sky})`} />
      <Scene v={variant} />
    </svg>
  );
}
