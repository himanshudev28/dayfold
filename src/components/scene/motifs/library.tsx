import React from "react";
import type { SceneMotif } from "../SceneBanner";
import { Cut, Part } from "./cutpart";
import "./library.css";

/* Library: a reading nook by a tall arched window, between shelves of books. */

const INK = ["dl-library-b1", "dl-library-b2", "dl-library-b3", "dl-library-b4", "dl-library-b5"];

/** Book spines standing on a shelf whose top is at y; widths and heights are fixed by the seed. */
function Row({ x, y, width, seed }: { x: number; y: number; width: number; seed: number }) {
  const books: React.ReactNode[] = [];
  let at = x;
  for (let i = 0; ; i++) {
    const n = seed + i * 7;
    const w = 7 + (n % 4) * 2;
    const h = 28 + ((n * 5) % 13);
    if (at + w > x + width) break;
    const lean = i > 0 && n % 9 === 0 && at + w + 8 < x + width;
    books.push(
      <g key={i} transform={lean ? `rotate(9 ${at} ${y})` : undefined}>
        <rect x={at + 2} y={y - h + 2} width={w - 1} height={h - 2} fill="#0b1030" opacity="0.28" />
        <rect x={at} y={y - h} width={w - 1} height={h} rx="1.5" className={INK[n % 5]} />
        <rect x={at + 1} y={y - h + 6} width={w - 3} height="2.5" className="dl-library-gilt" />
        <rect x={at + 1} y={y - 9} width={w - 3} height="1.5" className="dl-library-gilt" />
      </g>,
    );
    at += lean ? w + 8 : w;
  }
  return <>{books}</>;
}

/* The wall: a cut-paper panel with an arched hole for the window. x = 260 - (px from right - 64).
   The glass runs from 190 to 306px from the right, so the sun or moon hangs inside it. */
const PANEL = "M6 0H260V320H2C0 262 10 214 5 150C0 96 8 52 6 0Z";
const ARCH = "M18 258V174C18 138 46 116 76 116S134 138 134 174V258Z";
const FRAME = "M10 262V174C10 133 41 108 76 108S142 133 142 174V262Z";

function Nook() {
  return (
    <svg className="dl-library-set" width="260" height="320" viewBox="0 0 260 320" data-wide>
      <path d={`${PANEL}${ARCH}`} fillRule="evenodd" transform="translate(-5 4)" fill="#0b1030" opacity="0.2" />
      <path d={`${PANEL}${ARCH}`} fillRule="evenodd" className="dl-library-wall" />
      <path d={`${FRAME}${ARCH}`} fillRule="evenodd" className="dl-library-trim" />
      <path d="M76 116V258M18 178H134M18 220H134" className="dl-library-bar" />
      {/* the seat under the window, with its cushions */}
      <g transform="translate(-20 0)">
      <Cut d="M22 260H170V272H22Z" c="dl-library-trim" />
      <Cut d="M28 272H164V320H28Z" c="dl-library-wood" />
      <path d="M40 282H92V312H40ZM100 282H152V312H100Z" className="dl-library-inset" />
      <Cut d="M32 260Q33 249 46 250H112Q122 252 122 260Z" c="dl-library-b1" />
      <Cut d="M126 260Q124 236 140 236Q158 234 158 260Z" c="dl-library-b3" />
      {/* open book on the seat */}
      <Cut d="M50 248Q66 241 80 248Q94 241 110 248L108 253Q94 248 80 254Q66 248 52 253Z" c="dl-library-page" />
      <path d="M80 248V253M57 248Q66 245 74 249M86 249Q94 245 103 248" className="dl-library-ink" />
      </g>
      {/* low bookcase beside the window */}
      <Cut d="M174 206H260V320H174Z" c="dl-library-wood" />
      <path d="M180 214H260V250H180ZM180 258H260V296H180Z" className="dl-library-inset" />
      <Row x={182} y={250} width={76} seed={3} />
      <Row x={182} y={296} width={76} seed={11} />
      <Cut d="M170 200H260V209H170Z" c="dl-library-trim" />
      {/* the lamp on top of it */}
      <Cut d="M200 196H224L218 200H206Z" c="dl-library-brass" dx={2} dy={2} />
      <path d="M212 196V172" className="dl-library-stem" />
      <Cut d="M200 150H224L234 176H190Z" c="dl-library-shade" />
      <path d="M190 172H234V176H190Z" className="dl-library-brass" />
      <Cut d="M236 200V190H254V200Z" c="dl-library-b2" dx={2} dy={2} />
      <Cut d="M234 190V183H256V190Z" c="dl-library-b4" dx={2} dy={2} />
    </svg>
  );
}

/* The tall case at the banner's edge. */
function Case() {
  return (
    <svg className="dl-library-set" width="68" height="320" viewBox="0 0 68 320">
      <Cut d="M4 0H68V320H4Z" c="dl-library-wood" dx={-5} />
      <path d="M11 96H68V140H11ZM11 148H68V194H11ZM11 202H68V248H11ZM11 256H68V302H11Z" className="dl-library-inset" />
      <Row x={13} y={140} width={56} seed={8} />
      <Row x={13} y={194} width={56} seed={2} />
      <Row x={13} y={248} width={56} seed={17} />
      <Row x={13} y={302} width={56} seed={6} />
      <path d="M4 140H68V147H4ZM4 194H68V201H4ZM4 248H68V255H4ZM4 302H68V309H4Z" className="dl-library-trim" />
    </svg>
  );
}

/* What a phone keeps: a low pile of books, under the sun or moon. */
function Pile() {
  return (
    <svg className="dl-library-set dl-library-pile" width="68" height="48" viewBox="0 0 68 48">
      <Cut d="M6 37H68V46H6Z" c="dl-library-b4" dx={-3} dy={2} />
      <Cut d="M12 29H64V37H12Z" c="dl-library-b2" dx={-3} dy={2} />
      <Cut d="M8 21H60V29H8Z" c="dl-library-b3" dx={-3} dy={2} />
      <Cut d="M16 14H62V21H16Z" c="dl-library-b1" dx={-3} dy={2} />
      <path d="M12 39H18V44H12ZM52 31H58V35H52ZM14 23H20V27H14ZM50 16H56V19H50Z" className="dl-library-gilt" />
    </svg>
  );
}

function Floor() {
  return (
    <svg className="dl-library-set" width="1200" height="20" viewBox="0 0 1200 20">
      <path d="M0 3H1200V20H0Z" className="dl-library-floor" />
      <path d="M0 3H1200" className="dl-library-floorline" />
      <path d="M900 20Q920 9 980 9H1150Q1176 10 1180 20Z" className="dl-library-rug" />
    </svg>
  );
}

const LEAF = "M2 7Q8 0 15 6Q9 13 2 7Z";

export const LibraryMotif: SceneMotif = () => (
  <>
    {/* behind the wall, so they show only through the window */}
    <Part name="dl-library-leaf" w={17} h={14} right={236} bottom={150} seconds={11} delay={-3} wide lift>
      <path d={LEAF} className="dl-library-leafa" />
    </Part>
    <Part name="dl-library-leaf" w={17} h={14} right={206} bottom={120} seconds={14} delay={-9} wide>
      <path d={LEAF} className="dl-library-leafb" />
    </Part>
    <div style={{ position: "absolute", right: 64, bottom: 0 }} data-wide>
      <Nook />
    </div>
    <div style={{ position: "absolute", right: 0, bottom: 0 }} data-wide>
      <Case />
    </div>
    <Floor />
    <Pile />
    <Part name="dl-library-glow" w={120} h={130} right={52} bottom={64} seconds={4.5} wide>
      <g className="dl-library-lit">
        <path d="M45 50H75L112 112H8Z" fill="#ffd27a" opacity="0.2" />
        <circle cx="60" cy="38" r="38" fill="#ffd27a" opacity="0.16" />
        <path d="M48 24H72L82 50H38Z" fill="#ffe3a1" opacity="0.85" />
      </g>
    </Part>
    <Part name="dl-library-curtain" w={48} h={172} right={170} bottom={44} origin="24px 0" seconds={5.5} wide lift>
      <Cut d="M6 2H38Q30 44 40 86Q48 128 38 168Q28 160 20 170Q12 160 4 166Q14 120 6 80Q0 44 6 2Z" c="dl-library-curtain-cloth" />
      <path d="M17 6Q12 60 20 100Q24 130 20 164M29 6Q24 54 32 96Q38 132 31 162" className="dl-library-fold" />
    </Part>
    <svg className="dl-library-set" width="150" height="190" viewBox="0 0 150 190" style={{ right: 170, bottom: 36 }} data-wide>
      <Cut d="M4 10H146V17H4Z" c="dl-library-brass" dx={2} dy={3} />
      {/* the tied-back curtain, on the side away from the sun */}
      <g transform="translate(150 0) scale(-1 1)">
      <Cut d="M14 17H36Q38 80 26 112Q38 150 32 176H18Q22 140 12 112Q18 60 14 17Z" c="dl-library-curtain-cloth" dx={-3} />
      <path d="M11 110H28" className="dl-library-stem" />
      </g>
    </svg>
    <Part name="dl-library-page" w={28} h={14} right={236} bottom={66} origin="0 12px" seconds={7} wide lift>
      <path d="M0 12Q10 1 27 5L26 9Q12 7 0 13Z" className="dl-library-page-leaf" />
    </Part>
    <Part name="dl-library-vine" w={36} h={70} right={62} bottom={52} origin="18px 0" seconds={6} delay={-2} wide>
      <path d="M18 2Q10 20 18 36T16 66" className="dl-library-stalk" />
      {[[15, 12, -30], [19, 24, 40], [14, 36, -45], [19, 48, 35], [15, 60, -20]].map(([x, y, a]) => (
        <path key={y} d={LEAF} className="dl-library-leafb" transform={`translate(${x - 8} ${y - 7}) rotate(${a} 8 7)`} />
      ))}
    </Part>
    <Part name="dl-library-ribbon" w={12} h={44} right={34} bottom={29} origin="6px 0" seconds={3.8} lift>
      <Cut d="M2 0H10V40L6 34L2 40Z" c="dl-library-b1" dx={2} dy={2} />
    </Part>
  </>
);
