import React from "react";
import type { SceneMotif } from "../SceneBanner";
import { Flat, Mover, Paper, Strip } from "./paper";
import "./family.css";

/* Family: a house and its courtyard, with a tulsi pot, washing, a swing and kites. */

const FIELD = "M0 180V158C140 150 260 164 420 156S640 150 760 154S1000 146 1200 154V180Z";
const YARD = "M0 180V168C160 162 320 172 480 166S660 164 760 162S900 166 1010 160S1140 158 1200 160V180Z";
const TREE = "M872 60C848 62 838 40 858 30C850 10 884-2 900 12C916-6 954 2 952 22C976 20 990 48 968 58C966 78 934 80 922 66C908 80 878 78 872 60Z";

const CLOTHES = [
  /* a sari length, a kurta, a child's shirt, a towel */
  { x: 876, y: 107, w: 18, color: "#e0455e", trim: "#ffd23f", d: "M1 1H17L16 42Q9 38 2 43Z", h: 44, seconds: 4.4, delay: -0.5 },
  { x: 894, y: 109, w: 26, color: "#3f7fe0", trim: "#fffaf0", d: "M7 1H19L25 9L21 13L19 10V33H7V10L5 13L1 9Z", h: 34, seconds: 3.7, delay: -2 },
  { x: 920, y: 109, w: 18, color: "#ffc53d", trim: "#e0455e", d: "M4 1H14L17 7L14 9V20H4V9L1 7Z", h: 22, seconds: 3.1, delay: -1.4 },
  { x: 940, y: 107, w: 16, color: "#2fae8f", trim: "#fffaf0", d: "M1 1H15V28H1Z", h: 30, seconds: 4, delay: -3 },
];

const KITES = [
  { x: 990, y: -2, size: 1, colors: ["#ff4f6d", "#ffc53d"], seconds: 5.4, delay: -1, wide: true },
  { x: 1146, y: 14, size: 0.8, colors: ["#7c5cff", "#ff8fc7"], seconds: 6.6, delay: -3.5, wide: false },
];

const win = (x: number, y: number) => `M${x} ${y + 24}V${y + 7}Q${x + 9} ${y - 5} ${x + 18} ${y + 7}V${y + 24}Z`;

export const FamilyMotif: SceneMotif = () => (
  <>
    <Strip>
      <Paper d={FIELD} c="var(--fa-field)" dx={0} dy={-4} />

      {/* the neem tree the swing hangs from */}
      <g data-wide="" data-far="" transform="translate(-122 0)">
        <Paper d="M899 166L904 104L884 72L890 69L908 94L912 56H918L917 92L938 66L944 70L919 106L923 166Z" c="var(--fa-trunk)" />
        <Paper d={TREE} c="var(--fa-leaf)" dx={5} dy={4} />
        <Flat d="M858 30C850 10 884-2 900 12C916-6 954 2 952 22C930 10 914 18 910 30C896 18 874 18 858 30Z" c="#ffffff" o={0.12} />
      </g>

      {/* the house: two storeys with a tiled roof */}
      <g data-wide="">
        <Paper d="M1030 166V72H1130V166Z" c="var(--fa-house)" dx={-5} dy={0} />
        <Paper d="M1018 76L1038 48H1130V76Z" c="var(--fa-roof)" dx={0} dy={5} />
        <Flat d="M1038 48H1130V53H1035Z" c="var(--fa-trim)" />
        <path d="M1044 54L1034 76M1060 54L1054 76M1076 54L1074 76M1092 54L1094 76M1108 54L1114 76" className="dl-family-tile" />
        <path d={win(1044, 84)} className="dl-family-window dl-family-lit" />
        <path d={win(1090, 84)} className="dl-family-window" />
        <Flat d="M1038 108h30v4h-30zM1084 108h30v4h-30z" c="var(--fa-trim)" />
        <Flat d="M1022 118H1130V126H1022Z" c="var(--fa-roof)" />
        <path d="M1058 166V138Q1073 120 1088 138V166Z" style={{ fill: "var(--fa-door)" }} />
        <path d="M1073 130V166" className="dl-family-tile" />
        {/* a toran of leaves and marigold over the door */}
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <path key={i} d={`M${1057 + i * 6} 128h6l-3 ${i % 2 ? 8 : 11}z`} fill={i % 2 ? "#f7821b" : "#3f9c5a"} />
        ))}
        <path d="M1034 126V166M1120 126V166" className="dl-family-pillar" />
      </g>
      {/* the near wing, which a phone keeps */}
      <Paper d="M1130 166V98H1200V166Z" c="var(--fa-wing)" dx={-4} dy={0} />
      <Paper d="M1122 102L1138 84H1200V102Z" c="var(--fa-roof)" dx={0} dy={4} />
      <Flat d="M1138 84H1200V88H1135Z" c="var(--fa-trim)" />
      <path d={win(1154, 112)} className="dl-family-window dl-family-lit" />
      <Flat d="M1150 136h26v4h-26z" c="var(--fa-trim)" />

      <Paper d={YARD} c="var(--fa-yard)" dx={0} dy={-3} />
      {/* rangoli before the door */}
      <g data-wide="">
        <ellipse cx="1073" cy="172" rx="22" ry="6" fill="#fffaf0" opacity="0.75" />
        <ellipse cx="1073" cy="172" rx="14" ry="4" fill="#e0455e" />
        <ellipse cx="1073" cy="172" rx="6" ry="2" fill="#ffd23f" />
      </g>
      {/* the tulsi on its stepped stand, with a lamp beside it */}
      <g data-wide="">
        <Paper d="M964 170h40v-7h-5v-5h-30v5h-5z" c="var(--fa-stand)" />
        <Paper d="M972 158l3-22h18l3 22z" c="#d8623c" />
        <Flat d="M971 131h26v6h-26z" c="#f08a55" />
        <Flat d="M980 142h8v10h-8z" c="#ffd23f" />
        <circle cx="1012" cy="161" r="9" className="dl-family-glow" />
        <path d="M1006 164q6 5 12 0z" fill="#a8482e" />
        <path d="M1012 164q-4-4 0-9q4 5 0 9z" fill="#ffc53d" />
      </g>
      {/* posts and line for the washing */}
      <g data-wide="" data-far="">
        <path d="M872 168V100M960 168V100" className="dl-family-post" />
        <path d="M872 104Q916 114 960 104" className="dl-family-cord" />
      </g>
    </Strip>

    <Mover className="dl-family-tulsi" x={963} y={100} w={42} h={32} seconds={4.2} origin="21px 32px" wide lift>
      <path d="M21 32V8M21 24L10 14M21 20L32 10" className="dl-family-stem" />
      {[[21, 6], [15, 12], [28, 13], [9, 13], [33, 9], [13, 22], [29, 22], [21, 17]].map(([x, y]) => (
        <ellipse key={`${x}-${y}`} cx={x} cy={y} rx="6" ry="4.5" style={{ fill: "var(--fa-tulsi)" }} />
      ))}
    </Mover>

    {CLOTHES.map((c) => (
      <Mover key={c.x} className="dl-family-cloth" x={c.x} y={c.y} w={c.w} h={c.h} seconds={c.seconds} delay={c.delay} origin="50% 0" wide far>
        <path d={c.d} transform="translate(2 2)" fill="#0b1030" opacity="0.2" />
        <path d={c.d} fill={c.color} />
        <path d={`M${c.w / 2 - 4} 1h8v3h-8z`} fill={c.trim} />
      </Mover>
    ))}

    {/* the swing: two ropes, a plank and a child */}
    <Mover className="dl-family-swing" x={808} y={62} w={34} h={86} seconds={3.4} origin="17px 0" wide far lift>
      <path d="M5 0V76M29 0V76" className="dl-family-cord" />
      <path d="M12 62Q17 52 22 62L24 75H10Z" fill="#ff7a45" />
      <circle cx="17" cy="53" r="6" fill="#8a5238" />
      <path d="M11 53q0-8 7-7t5 7q-6-5-12 0z" fill="#2a1830" />
      <path d="M12 78v7M22 78v7" className="dl-family-leg" />
      <path d="M2 74h30v5H2z" fill="#9a5b34" />
    </Mover>

    {KITES.map((k) => (
      <Mover key={k.x} className="dl-family-kite" x={k.x} y={k.y} w={44} h={82} seconds={k.seconds} delay={k.delay} origin="22px 82px" wide={k.wide} lift>
        <g transform={`scale(${k.size})`}>
          <path d="M22 30Q30 56 22 82" className="dl-family-cord" />
          <path d="M26 5L46 24L26 45L6 24Z" fill="#0b1030" opacity="0.2" />
          <path d="M22 1L2 20L22 41Z" fill={k.colors[0]} />
          <path d="M22 1L42 20L22 41Z" fill={k.colors[1]} />
          <path d="M22 37l-7 10h14z" fill={k.colors[1]} />
          <path d="M2 20Q22 8 42 20M22 1V41" className="dl-family-spar" />
        </g>
      </Mover>
    ))}
  </>
);
