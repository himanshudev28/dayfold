import React from "react";
import type { SceneMotif } from "../SceneBanner";
import { Flat, Mover, Paper, Strip } from "./paper";
import "./money.css";

/* Money: a small-town bazaar street, with a piggy-bank balloon and paper coins in the air. */

interface Shop {
  x: number;
  w: number;
  /* Top of the front, on the strip */
  top: number;
  wall: 1 | 2 | 3 | 4;
  awning: string;
  goods: "jars" | "fruit" | "sacks" | "cloth";
  wide?: boolean;
  far?: boolean;
}

const SHOPS: Shop[] = [
  { x: 676, w: 62, top: 128, wall: 2, awning: "#e0455e", goods: "sacks", wide: true, far: true },
  { x: 742, w: 70, top: 118, wall: 1, awning: "#2f9e8f", goods: "cloth", wide: true, far: true },
  { x: 816, w: 76, top: 94, wall: 3, awning: "#f0763a", goods: "jars", wide: true, far: true },
  { x: 896, w: 84, top: 74, wall: 4, awning: "#d6336c", goods: "fruit", wide: true },
  { x: 984, w: 70, top: 98, wall: 2, awning: "#2f6fd0", goods: "sacks", wide: true },
  { x: 1058, w: 66, top: 82, wall: 1, awning: "#2f9e8f", goods: "cloth", wide: true },
  { x: 1128, w: 72, top: 112, wall: 3, awning: "#e0455e", goods: "jars" },
];

/* The shop opening's floor and the awning's top, shared by every front */
const FLOOR = 170;
const AWNING = 132;
/* Shops whose awning is part of the still drawing, to stay within 12 movers */
const STILL = [676, 984];

function goods({ x, w, goods: kind }: Shop) {
  const left = x + 10;
  const n = Math.floor((w - 16) / 16);
  const spots = Array.from({ length: n }, (_, i) => left + i * 16);
  if (kind === "jars")
    return spots.map((s, i) => (
      <g key={s}>
        <path d={`M${s} 160q-2-8 3-10h6q5 2 3 10z`} fill={["#ffd36b", "#ff9a8b", "#9fe0c0"][i % 3]} />
        <path d={`M${s + 2} 147h8v3h-8z`} fill="#f4efe2" />
      </g>
    ));
  if (kind === "fruit")
    return spots.map((s, i) => (
      <g key={s} fill={["#f59a2e", "#7cbf4a", "#e0455e", "#ffd23f"][i % 4]}>
        <circle cx={s + 2} cy="157" r="3.5" />
        <circle cx={s + 9} cy="157" r="3.5" />
        <circle cx={s + 5.5} cy="151.5" r="3.5" />
      </g>
    ));
  if (kind === "sacks")
    return spots.map((s, i) => (
      <g key={s}>
        <path d={`M${s} 170q-3-13 3-15l-1-3h10l-1 3q6 2 3 15z`} fill="#d9b98a" />
        <ellipse cx={s + 6.5} cy="154" rx="5" ry="2" fill={["#d9432f", "#f2b630", "#f4efe2"][i % 3]} />
      </g>
    ));
  return spots.map((s, i) => (
    <path key={s} d={`M${s} 142h12v${[22, 18, 25][i % 3]}l-6-3l-6 3z`} fill={["#ff6f91", "#ffc53d", "#6f8cff"][i % 3]} />
  ));
}

function Front({ shop }: { shop: Shop }) {
  const { x, w, top, wall } = shop;
  const windows = Math.floor((w - 14) / 24);
  const first = x + (w - (windows * 24 - 10)) / 2;
  return (
    <g data-wide={shop.wide ? "" : undefined} data-far={shop.far ? "" : undefined}>
      <Paper d={`M${x} 180V${top}H${x + w}V180Z`} c={`var(--mo-wall-${wall})`} dx={4} dy={-3} />
      <Flat d={`M${x - 2} ${top - 5}H${x + w + 2}V${top}H${x - 2}Z`} c="var(--mo-trim)" />
      {top <= 100 &&
        Array.from({ length: windows }, (_, i) => (
          <g key={i}>
            <path d={`M${first + i * 24} ${top + 28}v-12q7-9 14 0v12z`} className={(i + wall) % 2 ? "dl-money-window dl-money-lit" : "dl-money-window"} />
            <path d={`M${first + i * 24 - 2} ${top + 28}h18v3h-18z`} style={{ fill: "var(--mo-trim)" }} />
          </g>
        ))}
      <path d={`M${x + 6} ${FLOOR}V${AWNING + 6}H${x + w - 6}V${FLOOR}Z`} className="dl-money-inside" />
      {goods(shop)}
      <path d={`M${x + 4} 160h${w - 8}v4h-${w - 8}z`} fill="#9a5b34" />
      {STILL.includes(x) && (
        <g transform={`translate(${x - 2} ${AWNING})`}>
          <Awning w={w} color={shop.awning} />
        </g>
      )}
    </g>
  );
}

/* A striped awning with a scalloped edge, drawn from its top left */
function Awning({ w, color }: { w: number; color: string }) {
  const n = 6;
  const step = (w + 4) / n;
  const strip = (i: number) => {
    const a = Math.round(i * step);
    const b = Math.round((i + 1) * step);
    const ta = Math.round(5 + i * ((w - 6) / n));
    const tb = Math.round(5 + (i + 1) * ((w - 6) / n));
    return `M${ta} 0H${tb}L${b} 13Q${(a + b) / 2} 22 ${a} 13Z`;
  };
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <path key={i} d={strip(i)} transform="translate(2 4)" fill="#0b1030" opacity="0.2" />
      ))}
      {Array.from({ length: n }, (_, i) => (
        <path key={i} d={strip(i)} fill={i % 2 ? "#fff3da" : color} />
      ))}
    </>
  );
}

/* Coins drifting down like leaves: gold discs with a plain ring */
const COINS = [
  { x: 786, y: 42, r: 8, seconds: 6.5, delay: -1, far: true },
  { x: 860, y: 26, r: 9, seconds: 7.2, delay: -2, far: true },
  { x: 1028, y: 48, r: 7, seconds: 5.9, delay: -4.5, far: false },
  { x: 1090, y: 20, r: 6, seconds: 6.8, delay: -0.5, far: false },
];

const STRING = [
  { x: 815, y: 84, w: 82, seconds: 4.8, delay: -1, far: true },
  { x: 982, y: 88, w: 78, seconds: 5.6, delay: -3, far: false },
];

export const MoneyMotif: SceneMotif = () => (
  <>
    <Strip>
      {SHOPS.map((shop) => (
        <Front key={shop.x} shop={shop} />
      ))}
      <Flat d="M0 170H1200V180H0Z" c="var(--mo-street)" />
      <Flat d="M0 170H1200V172H0Z" c="var(--mo-trim)" />
    </Strip>

    {SHOPS.filter((shop) => !STILL.includes(shop.x)).map((shop, i) => (
      <Mover
        key={shop.x}
        className="dl-money-awning"
        x={shop.x - 2}
        y={AWNING}
        w={shop.w + 4}
        h={18}
        seconds={3.4 + (i % 3) * 0.5}
        delay={-i}
        origin="50% 0"
        wide={shop.wide}
        far={shop.far}
      >
        <Awning w={shop.w} color={shop.awning} />
      </Mover>
    ))}

    {STRING.map((s) => (
      <Mover key={s.x} className="dl-money-garland" x={s.x} y={s.y} w={s.w} h={22} seconds={s.seconds} delay={s.delay} origin="50% 0" wide far={s.far}>
        <path d={`M0 2Q${s.w / 2} 24 ${s.w} 2`} className="dl-money-garland-cord" />
        {Array.from({ length: 9 }, (_, i) => {
          const t = (i + 0.5) / 9;
          return <circle key={i} cx={Math.round(t * s.w)} cy={Math.round(2 + 44 * t * (1 - t))} r="3.6" fill={i % 2 ? "#ffd23f" : "#f7821b"} />;
        })}
      </Mover>
    ))}

    {COINS.map((coin) => (
      <Mover key={coin.x} className="dl-money-coin" x={coin.x} y={coin.y} w={coin.r * 2} h={coin.r * 2} seconds={coin.seconds} delay={coin.delay} wide far={coin.far}>
        <circle cx={coin.r + 2} cy={coin.r + 3} r={coin.r} fill="#0b1030" opacity="0.2" />
        <circle cx={coin.r} cy={coin.r} r={coin.r} fill="#f2a922" />
        <circle cx={coin.r} cy={coin.r} r={coin.r * 0.68} fill="#ffd65c" />
        <circle cx={coin.r} cy={coin.r} r={coin.r * 0.26} fill="#f2a922" />
      </Mover>
    ))}

    {/* the piggy-bank balloon, high at the right edge so a phone has it too */}
    <Mover className="dl-money-pig" x={1128} y={0} w={68} h={96} seconds={7.5} delay={-2} origin="50% 40%" lift>
      <path d="M22 52L29 74M46 52L39 74" className="dl-money-rope" />
      <g transform="translate(3 4)" fill="#0b1030" opacity="0.2">
        <ellipse cx="33" cy="32" rx="28" ry="24" />
        <path d="M26 73h16l-2 14H28z" />
      </g>
      <path d="M14 18L12 3L28 10ZM40 10L55 4L52 20Z" fill="#f06a93" />
      <ellipse cx="33" cy="32" rx="28" ry="24" fill="#ff8fb1" />
      <path d="M8 44Q33 64 58 44Q52 57 33 57T8 44Z" fill="#f06a93" />
      <path d="M61 28q8-5 6 3t-6 2" className="dl-money-tail" />
      <rect x="25" y="10" width="17" height="4" rx="2" fill="#a63d68" />
      <ellipse cx="22" cy="37" rx="11" ry="8" fill="#ffc0d3" />
      <circle cx="18" cy="37" r="2" fill="#a63d68" />
      <circle cx="26" cy="37" r="2" fill="#a63d68" />
      <circle cx="16" cy="25" r="2.6" fill="#3a1f3d" />
      <circle cx="33" cy="25" r="2.6" fill="#3a1f3d" />
      <path d="M26 73h16l-2 14H28z" fill="#b9773d" />
      <path d="M25 73h18v4H25z" fill="#8c5530" />
    </Mover>
  </>
);
