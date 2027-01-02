import React from "react";
import type { SceneMotif } from "../SceneBanner";
import { Flat, Mover, Paper, Strip } from "./paper";
import "./health.css";

/* Health: a park at the edge of a lake, with a running path along the shore. */

const BANK = "M0 180V122C120 108 230 132 370 120S590 112 720 122S890 98 1000 108S1130 100 1200 104V180Z";
const LAWN = "M0 180V140C170 130 300 146 470 136S760 130 900 136S1080 126 1200 132V180Z";
const PATH = "M0 148C200 142 330 154 520 147S800 142 920 147S1100 140 1200 143V154C1100 151 1000 158 920 157S700 152 520 157S200 152 0 158Z";
const LAKE = "M0 180V158C200 152 330 164 520 158S800 153 920 158S1100 152 1200 154V180Z";

interface Tree {
  /* Foot of the trunk on the strip */
  x: number;
  foot: number;
  /* Canopy width */
  size: number;
  tone: "a" | "b" | "c";
  seconds: number;
  delay: number;
  wide?: boolean;
  far?: boolean;
  lift?: boolean;
}

const TREES: Tree[] = [
  { x: 800, foot: 132, size: 58, tone: "b", seconds: 5.6, delay: -2, wide: true, far: true },
  { x: 1000, foot: 128, size: 88, tone: "a", seconds: 6.8, delay: -1, wide: true, lift: true },
  { x: 1062, foot: 134, size: 54, tone: "c", seconds: 5.1, delay: -3, wide: true },
  { x: 1164, foot: 134, size: 70, tone: "b", seconds: 6.1, delay: -0.5, lift: true },
];

const trunkTop = (tree: Tree) => tree.foot - Math.round(tree.size * 0.5);

/* A clump of three paper rounds in a box 100 wide and 88 high */
const CROWN = "M22 74C6 74 0 60 7 50C0 36 12 22 27 26C29 8 48 0 61 9C75 5 89 18 84 32C100 37 101 60 86 68C82 82 62 84 52 76C44 84 28 83 22 74Z";
const CROWN_LIGHT = "M27 26C29 8 48 0 61 9C75 5 89 18 84 32C70 24 57 28 52 40C48 28 38 23 27 26Z";

const BIRDS = [
  { x: 852, y: 40, s: 1, seconds: 9, delay: -2, far: true },
  { x: 884, y: 56, s: 0.75, seconds: 7.5, delay: -5, far: false },
  { x: 1090, y: 30, s: 0.9, seconds: 10, delay: -1, far: false },
];

const DUCKS = [
  { x: 872, y: 150, seconds: 8.4, delay: -1, far: true },
  { x: 1150, y: 156, seconds: 7.2, delay: -2.5, far: false },
];

const RIPPLES = [
  { x: 960, y: 166, seconds: 6, delay: -2 },
  { x: 1066, y: 172, seconds: 7.4, delay: -5 },
];

export const HealthMotif: SceneMotif = () => (
  <>
    <Strip>
      <Paper d={BANK} c="var(--he-bank)" dx={0} dy={-4} />
      {TREES.map((tree) => (
        <g key={tree.x} data-wide={tree.wide ? "" : undefined} data-far={tree.far ? "" : undefined}>
          <Paper
            d={`M${tree.x - 4} ${tree.foot + 4}L${tree.x - 2} ${trunkTop(tree)}h4L${tree.x + 4} ${tree.foot + 4}Z`}
            c="var(--he-trunk)"
          />
        </g>
      ))}
      <Paper d={LAWN} c="var(--he-lawn)" dx={0} dy={-4} />
      {/* a bench and a park lamp */}
      <g data-wide="">
        <path d="M934 130h34v4h-34zM934 137h34v4h-34zM938 134h3v11h-3zM961 134h3v11h-3z" style={{ fill: "var(--he-bench)" }} />
        <path d="M1110 142V96" className="dl-health-post" />
        <circle cx="1110" cy="94" r="10" className="dl-health-halo" />
        <path d="M1104 98l2-9h8l2 9z" className="dl-health-lamp" />
      </g>
      <Paper d={PATH} c="var(--he-path)" dx={0} dy={-3} />
      <Paper d={LAKE} c="var(--he-lake)" dx={0} dy={-4} />
      <Flat d="M776 170h44v2h-44zM1004 163h30v2h-30zM1124 171h52v2h-52zM600 168h60v2h-60z" c="var(--he-glint)" o={0.6} />
      {/* lily pads */}
      <Flat d="M916 174a10 4 0 1 0 20 0l-10 0zM940 170a7 3 0 1 0 14 0l-7 0z" c="var(--he-bank)" />
    </Strip>

    {TREES.map((tree) => {
      const h = Math.round(tree.size * 0.88);
      return (
        <Mover
          key={tree.x}
          className="dl-health-tree"
          x={tree.x - tree.size / 2}
          y={trunkTop(tree) - h + Math.round(tree.size * 0.14)}
          w={tree.size}
          h={h}
          seconds={tree.seconds}
          delay={tree.delay}
          origin={`${tree.size / 2}px ${h}px`}
          wide={tree.wide}
          far={tree.far}
          lift={tree.lift}
        >
          <g transform={`scale(${tree.size / 100})`}>
            <path d={CROWN} transform="translate(5 6)" fill="#0b1030" opacity="0.2" />
            <path d={CROWN} style={{ fill: `var(--he-leaf-${tree.tone})` }} />
            <path d={CROWN_LIGHT} fill="#fff" opacity="0.14" />
          </g>
        </Mover>
      );
    })}

    <Mover className="dl-health-rider" x={884} y={108} w={52} h={44} seconds={30} delay={-4} wide lift>
      <g className="dl-health-wheel">
        <circle cx="11" cy="33" r="9" />
        <circle cx="40" cy="33" r="9" />
      </g>
      <path d="M11 33L20 22H34L40 33M20 22L27 33H11M34 22L27 33M34 22L32 17H37M17 19H23" className="dl-health-frame" />
      {/* the rider: leg, body, arm, head */}
      <path d="M21 20L29 25L27 34" className="dl-health-leg" />
      <path d="M18 19Q20 7 30 6L34 12L24 21Z" fill="#ff7a45" />
      <path d="M29 10L35 18" className="dl-health-arm" />
      <circle cx="33" cy="4" r="5" fill="#8a5238" />
      <path d="M28 4q1-6 7-5t4 5z" fill="#ffd35c" />
    </Mover>

    {DUCKS.map((duck) => (
      <Mover key={duck.x} className="dl-health-duck" x={duck.x} y={duck.y} w={26} h={18} seconds={duck.seconds} delay={duck.delay} far={duck.far} wide={duck.far}>
        <path d="M2 8Q8 6 12 9Q15 9 15 5Q16 0 20 2Q23 3 22 6L26 7L21 9Q22 16 12 16Q3 16 2 8Z" fill="#fff6e4" />
        <path d="M21 6l5 1l-5 2z" fill="#f59a2e" />
        <path d="M6 10q6 4 10 0q-3 6-10 0z" fill="#e6d3ae" />
        <path d="M0 16h26" className="dl-health-water" />
      </Mover>
    ))}

    {RIPPLES.map((ripple) => (
      <Mover key={ripple.x} className="dl-health-ripple" x={ripple.x} y={ripple.y} w={40} h={4} seconds={ripple.seconds} delay={ripple.delay} wide>
        <path d="M0 1h26v2H0zM30 1h10v2H30z" className="dl-health-glint" />
      </Mover>
    ))}

    {BIRDS.map((bird) => (
      <Mover key={bird.x} className="dl-health-bird" x={bird.x} y={bird.y} w={26} h={12} seconds={bird.seconds} delay={bird.delay} wide far={bird.far}>
        <g transform={`scale(${bird.s})`}>
          <path d="M0 6Q7-2 13 6Q19-2 26 6Q19 3 13 10Q7 3 0 6Z" className="dl-health-birdfill" />
        </g>
      </Mover>
    ))}
  </>
);
