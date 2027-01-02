/**
 * The mountain behind the goals: our own cut-paper layers. A winding road climbs
 * from the valley to the summit; each goal has a flag on it and the climber
 * stands as far up as the milestones are ticked.
 */
import React from "react";
import type { GoalItem, ToneKey } from "@/lib/types";

/** The road, as cubic curves from the valley to the summit. The flags and climber stand on these. */
const ROAD = [
  [[96, 346], [230, 336], [430, 320], [392, 284]],
  [[392, 284], [356, 250], [252, 268], [294, 226]],
  [[294, 226], [340, 182], [484, 196], [458, 150]],
  [[458, 150], [442, 122], [476, 100], [492, 58]],
] as const;

const ROAD_PATH = `M${ROAD[0][0].join(" ")} ${ROAD.map(([, a, b, c]) => `C ${a.join(" ")} ${b.join(" ")} ${c.join(" ")}`).join(" ")}`;

const point = (seg: (typeof ROAD)[number], u: number) => {
  const [a, b, c, d] = seg;
  const v = 1 - u;
  const at = (i: 0 | 1) => v * v * v * a[i] + 3 * v * v * u * b[i] + 3 * v * u * u * c[i] + u * u * u * d[i];
  return [at(0), at(1)] as const;
};

/** Points along the road with their distance from the start, so `t` means distance walked. */
const STEPS = (() => {
  const out: { x: number; y: number; at: number }[] = [];
  let at = 0;
  for (const seg of ROAD) {
    for (let i = out.length ? 1 : 0; i <= 24; i += 1) {
      const [x, y] = point(seg, i / 24);
      const last = out[out.length - 1];
      if (last) at += Math.hypot(x - last.x, y - last.y);
      out.push({ x, y, at });
    }
  }
  return out;
})();

/** t = 0 in the valley, 1 at the summit. */
export function onSummitRoad(t: number) {
  const length = STEPS[STEPS.length - 1].at;
  const wanted = Math.min(1, Math.max(0, t)) * length;
  const i = Math.max(1, STEPS.findIndex((s) => s.at >= wanted - 1e-9));
  const a = STEPS[i - 1];
  const b = STEPS[i] ?? STEPS[STEPS.length - 1];
  const u = b.at === a.at ? 0 : (wanted - a.at) / (b.at - a.at);
  // Rounded so server and browser print the same digits
  return { x: Math.round((a.x + (b.x - a.x) * u) * 10) / 10, y: Math.round((a.y + (b.y - a.y) * u) * 10) / 10 };
}

/** Where the flag of goal `i` of `n` stands: spread along the road, so every goal has one. */
const flagPosition = (i: number, n: number) => onSummitRoad(n < 2 ? 0.4 : 0.16 + (0.66 * i) / (n - 1));

/** With more flags than this only the chosen one is labelled, or the labels would cover each other. */
const MAX_LABELLED_FLAGS = 5;

const toneColor = (tone: ToneKey) => `var(--dl-tone-${tone})`;

const CLOUD = "M0 30 h84 a13 13 0 0 0 -8 -22 a20 20 0 0 0 -33 -8 a16 16 0 0 0 -31 10 a11 11 0 0 0 -12 20 Z";

export function MountainScene({
  goals, selectedId, progress, year, onSelect,
}: {
  goals: GoalItem[];
  selectedId: string;
  /** Share of all milestones ticked, 0 to 100. */
  progress: number;
  year: number;
  onSelect: (id: string) => void;
}) {
  const climber = onSummitRoad(Math.min(0.92, Math.max(0.07, progress / 100)));
  return (
    <svg viewBox="0 0 600 360" preserveAspectRatio="xMidYMax slice" className="absolute inset-0 block h-full w-full lg:static">
      <defs>
        <linearGradient id="mtnSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#6eb0f7" />
          <stop offset="65%" stopColor="#a9d1ff" />
          <stop offset="100%" stopColor="#dceeff" />
        </linearGradient>
      </defs>
      <rect width="600" height="360" fill="url(#mtnSky)" />
      {/* Sun and its glow */}
      <circle cx="64" cy="124" r="52" fill="#fff4bd" opacity="0.28" />
      <circle cx="64" cy="124" r="36" fill="#fff0a8" opacity="0.5" />
      <circle cx="64" cy="124" r="22" fill="#ffd65c" />
      <g transform="translate(150 66)" opacity="0.9">
        <g className="anim-drift-a"><path d={CLOUD} fill="#fff" /></g>
      </g>
      <g transform="translate(288 34) scale(0.62)" opacity="0.8">
        <g className="anim-drift-b"><path d={CLOUD} fill="#fff" /></g>
      </g>
      {/* Distant range */}
      <path d="M-10 300 L70 196 L108 226 L180 150 L262 240 L300 214 L372 290 Z" fill="#a9bbe4" />
      <path d="M180 150 L262 240 L216 252 Z" fill="#9aadda" />
      <path d="M352 292 L470 190 L512 214 L560 172 L640 300 Z" fill="#94a9d9" />
      {/* The mountain: a lit face, a shaded face and a snow cap of both */}
      <path d="M-24 360 L150 262 L196 268 L330 156 L372 166 L492 54 L630 360 Z" fill="#7383bf" />
      <path d="M492 54 L630 360 L430 360 L470 270 L448 206 L486 140 Z" fill="#5b6ba3" />
      <path d="M492 54 L438 104 L456 106 L462 118 L478 96 L492 110 Z" fill="#fff" />
      <path d="M492 54 L492 110 L504 98 L516 122 L522 112 L530 138 Z" fill="#cfd9f4" />
      {/* Foothills */}
      <path d="M0 318 Q 110 270 220 322 T 440 326 T 620 298 V360 H0 Z" fill="#5fae6a" />
      <path d="M0 340 Q 190 306 390 344 T 620 336 V360 H0 Z" fill="#3f8f55" />
      {[[34, 318], [56, 326], [548, 318], [570, 308], [352, 338]].map(([x, y]) => (
        <path key={x} d={`M${x} ${y - 24} L${x + 10} ${y} H${x - 10} Z`} fill="#226b43" />
      ))}
      {/* The road: edge, surface, centre dashes */}
      <path d={ROAD_PATH} fill="none" stroke="#f3e3bd" strokeWidth="15" strokeLinecap="round" />
      <path d={ROAD_PATH} fill="none" stroke="#6a6f8c" strokeWidth="10" strokeLinecap="round" />
      <path d={ROAD_PATH} fill="none" stroke="#fff" strokeWidth="1.8" strokeDasharray="6 8" strokeLinecap="round" />
      <g transform="translate(492, 56)" className="anim-flag anim-flag-on">
        <path d="M-1.5 0 v-32 h3 v32 Z" fill="#0e1530" />
        <polygon points="0,-32 24,-25 0,-18" fill="#ffc53d" className="flag-cloth" />
        <text x="-38" y="-12" fontSize="12" fontWeight="700" fill="#0e1530">{year + 1}</text>
      </g>
      {/* The climber stands as far up the road as the milestones are ticked, behind the labels */}
      <g
        pointerEvents="none"
        style={{
          transform: `translate(${climber.x}px, ${climber.y - 20}px)`,
          transition: "transform 1.1s cubic-bezier(0.34,1.4,0.64,1)",
        }}
      >
        <g className="anim-climber">
          <line x1="-10" y1="22" x2="-4" y2="0" stroke="#4a3728" strokeWidth="2.2" />
          <line x1="-2" y1="6" x2="-6" y2="18" stroke="#1e2b4d" strokeWidth="2.6" strokeLinecap="round" />
          <line x1="3" y1="6" x2="7" y2="18" stroke="#1e2b4d" strokeWidth="2.6" strokeLinecap="round" />
          <rect x="-5" y="-12" width="11" height="17" rx="4" fill="#e5486a" />
          <rect x="-11" y="-11" width="7" height="12" rx="2" fill="#3451e8" />
          <circle cx="0" cy="-19" r="6" fill="#e8b48f" />
          <path d="M-6 -20 q6 -7 12 0" fill="#2b1d16" />
        </g>
      </g>
      {goals.map((goal, idx) => {
        const pos = flagPosition(idx, goals.length);
        const done = goal.milestones.filter((m) => m.done).length;
        const pct = Math.round((done / Math.max(1, goal.milestones.length)) * 100);
        const active = goal.id === selectedId;
        return (
          <g
            key={goal.id}
            transform={`translate(${pos.x}, ${pos.y})`}
            onClick={() => onSelect(goal.id)}
            className={`anim-flag cursor-pointer ${active ? "anim-flag-on" : ""}`}
          >
            <circle r={active ? 9.5 : 7} fill="#fff" stroke={toneColor(goal.tone)} strokeWidth="3" />
            <path d="M-1.4 0 v-44 h2.8 v44 Z" fill="#1f2744" />
            <polygon points="0,-44 28,-36 0,-26" fill={toneColor(goal.tone)} className="flag-cloth" />
            {/* A phone scales the drawing too far down to read these; the names are below it */}
            {(active || goals.length <= MAX_LABELLED_FLAGS) && (
              // Left of its pole, clear of the next flag up; the lowest stays inside the picture
              <g transform={`translate(${Math.max(-104, 40 - pos.x)}, -71)`} className="max-sm:hidden">
                <rect width="128" height="22" rx="11" fill="#ffffff" opacity="0.96" />
                <text x="64" y="15" textAnchor="middle" fontSize="11" fontWeight="600" fill="#0e1530">
                  {pct}% · {goal.shortTitle}
                </text>
              </g>
            )}
          </g>
        );
      })}
      {/* The cottage where the path starts */}
      <g transform="translate(58, 310)">
        <path d="M-15 14 h30 v22 h-30 Z" fill="#fff" />
        <path d="M-20 15 L0 0 L20 15 Z" fill="#ff7854" />
        <rect x="-5" y="23" width="10" height="13" rx="1.5" fill="#3451e8" />
        <rect x="6" y="19" width="5" height="5" rx="1" fill="#ffc53d" />
      </g>
    </svg>
  );
}
