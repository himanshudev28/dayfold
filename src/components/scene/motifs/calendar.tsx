import React from "react";
import type { SceneMotif } from "../SceneBanner";
import "./calendar.css";

/* Calendar: paper kites over flat rooftops, as on a festival afternoon. */

interface Kite {
  /* The flyer's hand, in px from the right and bottom edges */
  right: number;
  bottom: number;
  /* The kite's centre, from the hand: across (left is negative) and up */
  dx: number;
  up: number;
  size: number;
  colors: [string, string];
  lean: number;
  seconds: number;
  delay: number;
  wide?: boolean;
  /* Reaches past 320px from the right edge */
  far?: boolean;
  lift?: boolean;
  tail?: boolean;
  lantern?: boolean;
}

const KITES: Kite[] = [
  { right: 74, bottom: 30, dx: 32, up: 136, size: 1.18, colors: ["#ff4f6d", "#ffc53d"], lean: 14, seconds: 5.2, delay: -1.1, lift: true, tail: true, lantern: true },
  { right: 206, bottom: 40, dx: 34, up: 126, size: 1.02, colors: ["#7c5cff", "#ff8fc7"], lean: -12, seconds: 6.4, delay: -3.3, wide: true, lift: true, tail: true },
  { right: 318, bottom: 28, dx: -26, up: 86, size: 0.76, colors: ["#12b39a", "#fff1c9"], lean: -18, seconds: 4.6, delay: -0.6, wide: true, far: true, lift: true },
  { right: 132, bottom: 32, dx: 40, up: 80, size: 0.68, colors: ["#ff8a34", "#3c4fd0"], lean: 20, seconds: 4.9, delay: -2.4, wide: true, lift: true, tail: true, lantern: true },
  { right: 386, bottom: 40, dx: 14, up: 142, size: 0.6, colors: ["#ffc53d", "#e0436b"], lean: 8, seconds: 7, delay: -4.2, wide: true, far: true },
];

const DIAMOND = "M30 3L56 28L30 58L4 28Z";
const TAIL_FIN = "M30 55L21 68L39 68Z";

function KiteOnString({ kite }: { kite: Kite }) {
  const half = Math.abs(kite.dx) + 34;
  const width = half * 2;
  const height = kite.up + 40;
  const x = half + kite.dx;
  const y = height - kite.up;
  const [main, second] = kite.colors;
  const timing = { animationDuration: `${kite.seconds}s`, animationDelay: `${kite.delay}s` };
  return (
    <div
      className="dl-calendar-kite"
      data-wide={kite.wide || undefined}
      data-far={kite.far || undefined}
      data-lift={kite.lift || undefined}
      style={{
        right: kite.right - half,
        bottom: kite.bottom,
        width,
        height,
        transformOrigin: `${half}px ${height}px`,
        ...timing,
      }}
    >
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} overflow="visible">
        <path
          d={`M${half} ${height}Q${Math.round(half + kite.dx * 0.9)} ${Math.round(height - kite.up * 0.3)} ${x} ${y}`}
          className="dl-calendar-string"
        />
        <g transform={`translate(${x} ${y}) rotate(${kite.lean}) scale(${kite.size}) translate(-30 -28)`}>
          <g transform="translate(4 6)" fill="#0b1030" opacity="0.22">
            <path d={DIAMOND} />
            <path d={TAIL_FIN} />
          </g>
          <path d={TAIL_FIN} fill={second} />
          <path d="M30 3L4 28L30 58Z" fill={main} />
          <path d="M30 3L56 28L30 58Z" fill={second} />
          <path d="M30 14L43 28L30 44L17 28Z" fill="#fffaf0" opacity="0.88" />
          <path d="M30 14L43 28L30 44Z" fill={main} />
          <path d="M4 28Q30 12 56 28M30 3V58" stroke="#3a1f3d" strokeOpacity="0.45" strokeWidth="1.5" fill="none" />
        </g>
        {kite.lantern && (
          <g className="dl-calendar-lantern" transform={`translate(${Math.round(x - kite.dx * 0.16)} ${Math.round(y + kite.up * 0.34)})`}>
            <circle r="13" fill="#ffb347" opacity="0.28" />
            <path d="M-5-7H5L7 6H-7Z" fill="#ffcf6b" />
            <rect x="-4" y="6" width="8" height="2" fill="#a85b2a" />
          </g>
        )}
      </svg>
      {kite.tail && (
        <div
          className="dl-calendar-tail"
          style={{ left: x - 10, top: y + Math.round(36 * kite.size), ...timing, animationDuration: `${(kite.seconds / 2).toFixed(2)}s` }}
        >
          <svg width="20" height="36" viewBox="0 0 20 36">
            <path d="M10 0Q2 9 10 18T10 34" stroke={second} strokeWidth="1.5" fill="none" />
            <path d="M4 8L12 11L5 15ZM16 19L8 22L15 26Z" fill={main} />
          </svg>
        </div>
      )}
    </div>
  );
}

/* The rooftops, drawn once on a 1200 x 96 strip whose right end is the banner's right edge */
const BACK =
  "M0 96V52H70V40H150V58H236V34H262V26H300V34H330V56H420V44H520V62H600V36H700V50H770V30H792V20H830V30H862V54H930V38H1010V58H1084V28H1150V48H1200V96Z";
const FRONT =
  "M0 96V70H96V64H188V76H300V60H396V72H492V66H556V74H668V58H760V52H846V68H926V62H1006V54H1100V66H1200V96Z";
const LEDGES =
  "M0 70H96M96 64H188M188 76H300M300 60H396M396 72H492M492 66H556M556 74H668M668 58H760M760 52H846M846 68H926M926 62H1006M1006 54H1100M1100 66H1200";
/* Window corners: every other one is lit after dark */
const WINDOWS: [number, number][] = [
  [28, 80], [52, 80], [120, 74], [148, 74], [214, 84], [330, 72], [356, 72], [424, 82],
  [520, 76], [592, 82], [630, 82], [694, 68], [722, 68], [786, 62], [812, 62], [870, 78],
  [950, 72], [1032, 64], [1060, 64], [1126, 76], [1160, 76],
];

function Rooftops() {
  return (
    <svg className="dl-calendar-roofs" width="1200" height="96" viewBox="0 0 1200 96">
      <path d={BACK} transform="translate(0 -4)" fill="#0b1030" opacity="0.16" />
      <path d={BACK} className="dl-calendar-back" />
      {/* water tanks on their stands, and an aerial */}
      <g className="dl-calendar-tank">
        <path d="M1104 12h30v18h-30zM1108 30h3v8h-3zM1127 30h3v8h-3zM622 22h26v15h-26zM626 36h3v6h-3zM641 36h3v6h-3z" />
        <path d="M1102 9h34v5h-34zM620 19h30v5h-30z" />
      </g>
      <path d="M452 44V16M444 20H460M446 26H458" className="dl-calendar-aerial" />
      <path d={FRONT} transform="translate(0 -5)" fill="#0b1030" opacity="0.2" />
      <path d={FRONT} className="dl-calendar-front" />
      <path d={LEDGES} className="dl-calendar-ledge" />
      {WINDOWS.map(([x, y], i) => (
        <path
          key={`${x}-${y}`}
          d={`M${x} ${y + 12}v-8q5-6 10 0v8z`}
          className={i % 2 ? "dl-calendar-window dl-calendar-lit" : "dl-calendar-window"}
        />
      ))}
      {/* washing line between two posts */}
      <path d="M1014 54V28M1094 54V28" className="dl-calendar-aerial" />
      <path d="M1014 30Q1054 38 1094 30" className="dl-calendar-string" />
    </svg>
  );
}

/* Hung from the line: px from the strip's left end, and from its top */
const CLOTHS = [
  { x: 1024, y: 32, color: "#ff6f91", d: "M1 1H21L20 21Q11 18 2 22Z", seconds: 3.6, delay: -0.4 },
  { x: 1052, y: 34, color: "#ffe08a", d: "M1 1H25L24 17Q13 21 2 17Z", seconds: 4.3, delay: -2.1 },
];

export const CalendarMotif: SceneMotif = () => (
  <>
    <Rooftops />
    {CLOTHS.map((cloth) => (
      <div
        key={cloth.x}
        className="dl-calendar-cloth"
        style={{
          right: 1200 - cloth.x - 26,
          bottom: 96 - cloth.y - 24,
          animationDuration: `${cloth.seconds}s`,
          animationDelay: `${cloth.delay}s`,
        }}
      >
        <svg width="26" height="24" viewBox="0 0 26 24">
          <path d={cloth.d} transform="translate(1 2)" fill="#0b1030" opacity="0.2" />
          <path d={cloth.d} fill={cloth.color} />
        </svg>
      </div>
    ))}
    {KITES.map((kite) => (
      <KiteOnString key={kite.right} kite={kite} />
    ))}
  </>
);
