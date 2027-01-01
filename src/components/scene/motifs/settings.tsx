import React from "react";
import type { SceneMotif } from "../SceneBanner";
import { Cut, Part } from "./cutpart";
import "./settings.css";

/* Settings: a tidy workbench, a pegboard of tools and dials, a pendulum clock. */

const HOLES = Array.from({ length: 40 }, (_, i) => ({ x: 18 + (i % 8) * 18.5, y: 18 + Math.floor(i / 8) * 24 }));

/* Narrow enough to stay right of the sun and moon (74 to 238px from the right). */
function Pegboard() {
  return (
    <svg className="dl-settings-set" width="164" height="140" viewBox="0 0 164 140">
      <Cut d="M12 4H150Q158 4 158 12V128Q158 136 150 136H12Q4 136 4 128V12Q4 4 12 4Z" c="dl-settings-board" dx={-4} dy={5} />
      {HOLES.map((h) => (
        <circle key={`${h.x}-${h.y}`} cx={h.x} cy={h.y} r="1.8" className="dl-settings-hole" />
      ))}
      {/* spanner */}
      <g transform="translate(-8 0)">
        <Cut d="M30 26a11 11 0 0 1 7 20V92a11 11 0 1 1-10 0V46a11 11 0 0 1-4-18L28 37H36L37 28Z" c="dl-settings-steel" />
      </g>
      {/* hammer */}
      <g transform="translate(-14 0)">
        <Cut d="M56 28H88Q92 34 88 42H76V40H56Z" c="dl-settings-iron" />
        <Cut d="M67 42H77L79 106Q72 111 65 106Z" c="dl-settings-handle" />
      </g>
      {/* two dials */}
      {[44, 98].map((y) => (
        <g key={y} transform={`translate(120 ${y})`}>
          <circle cx="3" cy="4" r="21" fill="#0b1030" opacity="0.2" />
          <circle r="21" className="dl-settings-brass" />
          <circle r="16" className="dl-settings-face" />
          <path d="M-12 4L-8 2.5M-9-8L-6-5M0-13V-9M9-8L6-5M12 4L8 2.5" className="dl-settings-mark" />
          <circle r="2.5" className="dl-settings-ink" />
        </g>
      ))}
      <path d="M120 98L111 90" className="dl-settings-needle" />
    </svg>
  );
}

function Bench() {
  return (
    <svg className="dl-settings-set" width="1200" height="40" viewBox="0 0 1200 40">
      <path d="M0 6H1200V40H0Z" className="dl-settings-front" />
      <path d="M0 4H1200V16H0Z" className="dl-settings-top" />
      <path d="M0 16H1200V20H0Z" fill="#0b1030" opacity="0.2" />
      <path d="M900 24H990V34H900ZM1004 24H1094V34H1004Z" className="dl-settings-top" opacity="0.45" />
      <path d="M936 28H954M1040 28H1058" className="dl-settings-mark" />
    </svg>
  );
}

/* The switch panel standing on the bench. */
function Switches() {
  return (
    <svg className="dl-settings-set" width="96" height="42" viewBox="0 0 96 42">
      <Cut d="M4 8Q4 4 8 4H88Q92 4 92 8V40H4Z" c="dl-settings-panel" />
      {[14, 34, 54].map((x, i) => (
        <g key={x}>
          <rect x={x} y="12" width="12" height="22" rx="6" className="dl-settings-slot" />
          <circle cx={x + 6} cy={i === 1 ? 28 : 18} r="5" className={i === 1 ? "dl-settings-steel" : "dl-settings-accent"} />
        </g>
      ))}
      <circle cx="79" cy="23" r="6" className="dl-settings-slot" />
    </svg>
  );
}

/* What a phone keeps: a squat table clock, low enough to leave the sun or moon in view. */
function TableClock() {
  return (
    <svg className="dl-settings-set dl-settings-table" width="56" height="36" viewBox="0 0 56 36">
      <Cut d="M4 34V18Q4 2 28 2T52 18V34Z" c="dl-settings-case" dx={-3} dy={2} />
      <circle cx="28" cy="19" r="14" className="dl-settings-brass" />
      <circle cx="28" cy="19" r="11.5" className="dl-settings-face" />
      <path d="M28 19V12M28 19L33 21" className="dl-settings-hand" />
    </svg>
  );
}

function Clock() {
  return (
    <svg className="dl-settings-set" width="60" height="132" viewBox="0 0 60 132">
      <Cut d="M6 30Q6 2 30 2T54 30V122L30 130L6 122Z" c="dl-settings-case" dx={-4} dy={4} />
      <circle cx="30" cy="30" r="20" className="dl-settings-brass" />
      <circle cx="30" cy="30" r="16" className="dl-settings-face" />
      <path d="M30 16V19M30 41V44M16 30H19M41 30H44" className="dl-settings-mark" />
      <path d="M30 30V21M30 30L38 33" className="dl-settings-hand" />
      <path d="M15 58H45V112Q30 120 15 112Z" className="dl-settings-slot" />
    </svg>
  );
}

export const SettingsMotif: SceneMotif = () => (
  <>
    <div style={{ position: "absolute", right: 74, bottom: 58 }} data-wide>
      <Pegboard />
    </div>
    <Bench />
    <div style={{ position: "absolute", right: 104, bottom: 30 }} data-wide>
      <Switches />
    </div>
    <div style={{ position: "absolute", right: 8, bottom: 28 }} data-wide>
      <Clock />
    </div>
    <TableClock />
    <Part name="dl-settings-pendulum" w={24} h={52} right={26} bottom={48} origin="12px 0" seconds={1.6} wide lift>
      <path d="M12 0V38" className="dl-settings-rod" />
      <circle cx="12" cy="40" r="9" className="dl-settings-brass" />
      <circle cx="12" cy="40" r="4" className="dl-settings-face" />
    </Part>
    <Part name="dl-settings-second" w={30} h={30} right={23} bottom={115} seconds={60}>
      <path d="M15 18V3" className="dl-settings-needle" />
    </Part>
    <Part name="dl-settings-needle-swing" w={30} h={30} right={103} bottom={139} seconds={7} wide lift>
      <path d="M15 15L7 7" className="dl-settings-needle" />
    </Part>
    <Part name="dl-settings-lamp" w={10} h={10} right={116} bottom={44} seconds={3.2} wide>
      <circle cx="5" cy="5" r="4.5" fill="#6ff0a8" />
    </Part>
    <svg className="dl-settings-set" width="44" height="30" viewBox="0 0 44 30" style={{ right: 64, bottom: 30 }} data-wide>
      <Cut d="M8 8H34L31 28H11Z" c="dl-settings-panel" />
      <path d="M13 8V1M21 8V3M29 8V0" className="dl-settings-rod" />
    </svg>
  </>
);
