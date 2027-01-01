import React from "react";
import type { SceneMotif } from "../SceneBanner";
import { Flat, Mover, Paper, Strip } from "./paper";
import "./plans.css";

/* Plans: a hill road with switchbacks up to a summit, prayer flags and a cable car. */

const FAR_PEAK = "M716 158L792 86L812 98L836 72L866 104L936 158Z";
const FAR_SNOW = "M836 72L818 91L828 89L836 97L845 88L855 93Z";
const MAIN = "M850 164L930 94L948 100L1004 32L1040 74L1060 66L1142 164Z";
const MAIN_SHADE = "M1004 32L1040 74L1060 66L1142 164H1056L1024 98Z";
const SNOW = "M1004 32L977 65L990 62L999 74L1008 62L1019 70L1031 64Z";
const SIDE = "M1120 164L1166 82L1182 96L1192 88L1200 94V164Z";
const SIDE_SNOW = "M1166 82L1154 103L1163 100L1169 108L1175 97L1182 96Z";
const HILLS = "M0 180V150C90 140 170 156 280 148S470 136 590 148S760 138 860 146S1050 136 1200 142V180Z";
const NEAR = "M0 180V168C160 156 300 178 470 168S730 158 880 170S1090 162 1200 166V180Z";
/* Up the big mountain in four bends */
const ROAD = "M1052 138L944 120L1030 102L972 84L1010 64L1000 44";
const LOW_ROAD = "M0 166C200 156 340 172 540 162S760 154 884 158C950 162 1030 156 1052 138";

const PINES: [number, number, number][] = [
  [700, 148, 0.9], [722, 150, 0.7], [866, 148, 0.8], [1076, 144, 1], [1096, 148, 0.75], [1150, 142, 1.1], [1172, 148, 0.8],
];
const pine = (x: number, y: number, s: number) =>
  `M${x} ${Math.round(y - 30 * s)}l${Math.round(8 * s)} ${Math.round(12 * s)}h-${Math.round(4 * s)}l${Math.round(8 * s)} ${Math.round(13 * s)}h-${Math.round(24 * s)}l${Math.round(8 * s)}-${Math.round(13 * s)}h-${Math.round(4 * s)}z`;

const FLAG_COLORS = ["#3f7fe0", "#fffaf0", "#e0455e", "#2fae7a", "#ffc53d"];

/* A sagging string of five square flags, drawn from its left end */
function PrayerFlags() {
  return (
    <>
      <path d="M0 2Q36 20 72 6" className="dl-plans-cord" />
      {FLAG_COLORS.map((color, i) => {
        const x = 5 + i * 13;
        const y = [6, 10, 12, 11, 9][i];
        return <path key={color} d={`M${x} ${y}l10 1l-1 11l-9-2z`} fill={color} />;
      })}
    </>
  );
}

function Flag({ color }: { color: string }) {
  return (
    <>
      <path d="M1 3Q8 0 14 4T26 5L22 11L27 17Q19 19 13 15T1 15Z" transform="translate(1 2)" fill="#0b1030" opacity="0.2" />
      <path d="M1 3Q8 0 14 4T26 5L22 11L27 17Q19 19 13 15T1 15Z" fill={color} />
    </>
  );
}

const CLOUD = "M2 22C2 14 11 11 17 13C19 4 34 1 42 10C48 5 60 8 61 16C70 14 76 18 74 22Z";

export const PlansMotif: SceneMotif = () => (
  <>
    <Strip>
      <g data-wide="" data-far="">
        <Paper d={FAR_PEAK} c="var(--pl-far)" />
        <Flat d={FAR_SNOW} c="var(--pl-snow)" />
      </g>
      <g data-wide="">
        <Paper d={MAIN} c="var(--pl-rock)" dx={-5} dy={-2} />
        <Flat d={MAIN_SHADE} c="var(--pl-rock-shade)" />
        <Flat d={SNOW} c="var(--pl-snow)" />
        <path d={ROAD} transform="translate(1 3)" className="dl-plans-road-shadow" />
        <path d={ROAD} className="dl-plans-road" />
        <path d="M1003 34V8M945 102V76" className="dl-plans-pole" />
      </g>
      <Paper d={SIDE} c="var(--pl-rock)" />
      <Flat d={SIDE_SNOW} c="var(--pl-snow)" />
      <path d="M1166 84V66" className="dl-plans-pole" />
      {/* the cable, on a tower at each end */}
      <g data-wide="">
        <path d="M884 150L891 92L898 150M887 126H895M891 92V86" className="dl-plans-pole" />
        <path d="M891 88Q1040 98 1200 44" className="dl-plans-cord" />
      </g>
      <Paper d={HILLS} c="var(--pl-hill)" dx={0} dy={-5} />
      <path d={LOW_ROAD} className="dl-plans-road" />
      {PINES.map(([x, y, s]) => (
        <Paper key={x} d={pine(x, y, s)} c="var(--pl-pine)" />
      ))}
      {/* milestones: white stones with yellow caps */}
      {[780, 1040, 1188].map((x) => (
        <g key={x}>
          <path d={`M${x} 166v-9q5-7 10 0v9z`} fill="#f4efe2" />
          <path d={`M${x} 157q5-7 10 0z`} fill="#ffc53d" />
        </g>
      ))}
      <Paper d={NEAR} c="var(--pl-near)" dx={0} dy={-4} />
    </Strip>

    <Mover className="dl-plans-cloud" x={744} y={30} w={76} h={24} seconds={16} delay={-4} wide far>
      <path d={CLOUD} className="dl-plans-cloudfill" />
    </Mover>
    <Mover className="dl-plans-cloud" x={1042} y={48} w={76} h={24} seconds={21} delay={-13} wide lift>
      <path d={CLOUD} className="dl-plans-cloudfill" />
    </Mover>

    {/* rests on the cable at x 1090 and rides down and up it */}
    <Mover className="dl-plans-car" x={1073} y={72} w={34} h={38} seconds={13} wide lift>
      <path d="M14 2h6M17 2V14" className="dl-plans-pole" />
      <path d="M5 13h24q3 0 3 4v17q0 4-4 4H6q-4 0-4-4V17q0-4 3-4z" transform="translate(2 2)" fill="#0b1030" opacity="0.22" />
      <path d="M5 13h24q3 0 3 4v17q0 4-4 4H6q-4 0-4-4V17q0-4 3-4z" fill="#e8543f" />
      <path d="M6 18h9v9H6zM19 18h9v9h-9z" className="dl-plans-glass" />
    </Mover>

    <Mover className="dl-plans-flag" x={1004} y={8} w={28} h={20} seconds={2.4} origin="0 10px" wide>
      <Flag color="#ff8a34" />
    </Mover>
    <Mover className="dl-plans-flag" x={1167} y={66} w={28} h={20} seconds={2.9} delay={-1.2} origin="0 10px">
      <Flag color="#e0455e" />
    </Mover>

    <Mover className="dl-plans-prayer" x={945} y={76} w={72} h={30} seconds={4.4} origin="0 2px" wide lift>
      <PrayerFlags />
    </Mover>
    <Mover className="dl-plans-prayer" x={819} y={98} w={72} h={30} seconds={5.1} delay={-2} origin="72px 6px" wide far>
      <PrayerFlags />
    </Mover>

    {/* a painted goods lorry on the road below */}
    <Mover className="dl-plans-lorry" x={800} y={138} w={48} h={28} seconds={36} delay={-5} wide far lift>
      <path d="M2 4h28v17H2zM31 9h9l6 7v5H31z" transform="translate(2 2)" fill="#0b1030" opacity="0.22" />
      <path d="M2 4h28v17H2z" fill="#2f9e8f" />
      <path d="M2 9h28v4H2z" fill="#ffc53d" />
      <path d="M31 9h9l6 7v5H31z" fill="#f0763a" />
      <path d="M34 11h5l4 5h-9z" className="dl-plans-glass" />
      <circle cx="10" cy="22" r="5" fill="#2a2140" />
      <circle cx="38" cy="22" r="5" fill="#2a2140" />
      <circle cx="10" cy="22" r="2" fill="#d9d4e6" />
      <circle cx="38" cy="22" r="2" fill="#d9d4e6" />
    </Mover>
  </>
);
