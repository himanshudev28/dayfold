"use client";

/*
 * The scenery banner at the top of a page. It owns the page's only h1, the sky,
 * the far layers, the sun or moon, the left shade, the dark dimming and the one
 * glass control style. Each page brings a motif: its own foreground drawing.
 *
 *   <SceneBanner title="January" line="..." control={<>...</>} motif={CalendarMotif} />
 *
 * MOTIF CONTRACT (follow all of it; see motifs/calendar.tsx)
 *
 * 1. A file `motifs/<page>.tsx` exporting a component of type `SceneMotif<State>`,
 *    given `{ scene, paused, state }`. `scene` is the time of day to draw, `paused`
 *    is true off screen or in a hidden tab (CSS animations are already held by the
 *    frame; use it only to stop anything else), `state` is whatever the page passed
 *    as `state` to SceneBanner. No timers, no Date, no Math.random, no window.
 * 2. It imports its own `motifs/<page>.css`, which holds its colours (keyed on
 *    `.dl-scene[data-scene="night"]` and so on), its keyframes (names prefixed
 *    `dl-<page>-`) and its own `prefers-reduced-motion: reduce` rule.
 * 3. It draws inside a box that fills the banner and clips. Nothing is scaled:
 *    place things in px from the RIGHT and BOTTOM edges (ground) or RIGHT and TOP
 *    (sky), so wide, phone and grown banners show the same drawing. A full-width
 *    ground strip is one static SVG 1200px wide, anchored right and bottom.
 * 4. Room: the banner is at least 220px high (phone 200px), and up to 1200px wide.
 *    The title sits on the left, so keep tall or bright things within 440px of the
 *    right edge. Give everything that reaches further than 72px from the right
 *    edge, above the ground strip, `data-wide`: it is hidden on narrow banners.
 *    The words may run to half the banner, so also give everything that reaches
 *    further than 320px from the right edge (sway included), above the ground
 *    strip, `data-far`: it is hidden on banners under 880px.
 * 5. Motion: at most 12 moving elements. Each is its own small SVG in a positioned
 *    `div` that carries the animation. Only `transform` and `opacity` move; set
 *    `transform-origin` in px. Never animate a node inside an SVG. Never write
 *    `will-change`: put `data-lift` on at most 4 of the moving divs and the frame
 *    adds it while running and removes it while paused.
 * 6. Drawing: our own cut paper, flat layered shapes. A soft shadow is the same
 *    shape drawn again, offset, in #0b1030 at low opacity. No SVG or CSS filters,
 *    no blur, no pointer parallax. Fixed, rounded coordinates; any id comes from
 *    `useId`. No text.
 * 7. Without animation (reduced motion) the resting drawing must look finished.
 *    The frame marks the whole art aria-hidden and takes no pointer events.
 *
 * CONTROLS: use `dl-scene-glass` for a pill button or a wrapper of several
 * (`<div className="dl-scene-glass"><button aria-pressed>`), also on a `select`.
 * There is no blur in it; do not add one.
 */

import React, { useRef, type ComponentType, type ReactNode } from "react";
import type { SceneMode } from "@/lib/types";
import { PALETTES } from "./palettes";
import { useMotionGate } from "./useMotionGate";
import { useScene } from "./useScene";
import "./SceneBanner.css";

export interface MotifProps<State = unknown> {
  scene: SceneMode;
  paused: boolean;
  state?: State;
}
export type SceneMotif<State = unknown> = ComponentType<MotifProps<State>>;

/*
 * The shade behind the title: a deep tint of each sky, never grey. The alpha is
 * what keeps white text at 4.5:1 over anything drawn under it in that scene.
 */
export const SHADE_ALPHA = 0.64;
export const SCENE_SHADE: Record<SceneMode, [number, number, number]> = {
  dawn: [74, 22, 72],
  day: [8, 38, 94],
  dusk: [38, 18, 82],
  night: [5, 10, 36],
};
/** Laid over the whole art in the dark theme. */
export const DARK_DIM = { rgb: [6, 9, 30] as [number, number, number], alpha: 0.34 };

/* Where the sun or moon hangs, in px from the right and top edges */
const ORB: Record<SceneMode, { right: number; top: number }> = {
  dawn: { right: 232, top: 76 },
  day: { right: 226, top: 12 },
  dusk: { right: 236, top: 86 },
  night: { right: 226, top: 16 },
};

/* Fixed spots from the right and top, so server and browser draw the same sky */
const STARS = Array.from({ length: 28 }, (_, i) => ({
  x: 1196 - ((i * i * 73 + i * 211 + 61) % 1180),
  y: 10 + ((i * i * i * 7 + i * 97 + 23) % 120),
  r: 1 + (i % 3) * 0.5,
}));

const FAR_BACK =
  "M0 130V74C90 52 170 88 268 70C372 50 430 30 540 52C640 72 704 60 790 40C890 18 966 58 1052 46C1120 36 1160 44 1200 34V130Z";
const FAR_FRONT =
  "M0 130V98C110 84 190 112 300 96C420 78 500 70 610 90C720 110 800 96 880 76C980 52 1060 92 1200 72V130Z";
const CLOUD =
  "M4 30C4 20 14 16 22 19C25 7 44 3 53 14C60 7 76 10 77 21C88 19 98 24 96 30Z";

function Orb({ scene }: { scene: SceneMode }) {
  const [glow, mid, core] = PALETTES[scene].sunLayers;
  return (
    <div className="dl-scene-orb" style={ORB[scene]}>
      <svg width="84" height="84" viewBox="0 0 84 84">
        <circle cx="42" cy="42" r="40" fill={glow} opacity="0.22" />
        {scene === "night" ? (
          <>
            <path d="M50 20a24 24 0 1 0 16 37a20 20 0 0 1-16-37z" transform="translate(2 4)" fill="#0b1030" opacity="0.28" />
            <path d="M50 20a24 24 0 1 0 16 37a20 20 0 0 1-16-37z" fill={glow} />
          </>
        ) : (
          <>
            <circle cx="44" cy="46" r="28" fill="#0b1030" opacity="0.14" />
            <circle cx="42" cy="42" r="28" fill={glow} />
            <circle cx="42" cy="42" r="21" fill={mid} />
            <circle cx="42" cy="42" r="14" fill={core} />
          </>
        )}
      </svg>
    </div>
  );
}

function FarLayers({ scene }: { scene: SceneMode }) {
  const { hills, cloud } = PALETTES[scene];
  return (
    <>
      {scene !== "day" && (
        <svg className="dl-scene-stars" width="1200" height="140" viewBox="0 0 1200 140">
          {STARS.slice(0, scene === "night" ? 28 : 8).map((s) => (
            <circle key={`${s.x}-${s.y}`} cx={s.x} cy={s.y} r={s.r} fill="#fff" opacity="0.85" />
          ))}
        </svg>
      )}
      <svg
        className="dl-scene-clouds"
        width="640"
        height="130"
        viewBox="0 0 640 130"
        opacity={scene === "night" ? 0.35 : 0.9}
      >
        {[
          "translate(36 58) scale(1.1)",
          "translate(270 18) scale(0.72)",
          "translate(520 82) scale(0.9)",
        ].map((place) => (
          <g key={place} transform={place}>
            <path d={CLOUD} transform="translate(2 4)" fill="#0b1030" opacity="0.14" />
            <path d={CLOUD} fill={cloud} />
          </g>
        ))}
      </svg>
      <svg className="dl-scene-far" width="1200" height="130" viewBox="0 0 1200 130">
        <path d={FAR_BACK} fill={hills[1]} opacity="0.55" />
        <path d={FAR_FRONT} transform="translate(0 -4)" fill="#0b1030" opacity="0.14" />
        <path d={FAR_FRONT} fill={hills[3]} opacity="0.6" />
      </svg>
    </>
  );
}

export interface SceneBannerProps<State = unknown> {
  title: ReactNode;
  line?: ReactNode;
  /** The page's own control, in glass; it sits under the line and may wrap. */
  control?: ReactNode;
  motif: SceneMotif<State>;
  /** Handed to the motif as it is. */
  state?: State;
  /** Draw this time of day instead of the shared one: for previews and tests. */
  scene?: SceneMode;
}

export function SceneBanner<State = unknown>({
  title,
  line,
  control,
  motif: Motif,
  state,
  scene: forced,
}: SceneBannerProps<State>) {
  const ref = useRef<HTMLElement>(null);
  const paused = useMotionGate(ref);
  const shared = useScene().scene;
  const scene = forced ?? shared;
  const [top, bottom] = PALETTES[scene].sky;
  const vars = {
    background: `linear-gradient(180deg, ${top}, ${bottom})`,
    "--scene-shade": SCENE_SHADE[scene].join(" "),
    "--scene-shade-a": SHADE_ALPHA,
    "--scene-dim": `rgb(${DARK_DIM.rgb.join(" ")} / ${DARK_DIM.alpha})`,
  } as React.CSSProperties;

  return (
    <header ref={ref} className="dl-scene" data-scene={scene} data-paused={paused || undefined}>
      <div className="dl-scene-art" style={vars} aria-hidden="true">
        <FarLayers scene={scene} />
        <Orb scene={scene} />
        <div className="dl-scene-shade" />
        <div className="dl-scene-motif">
          <Motif scene={scene} paused={paused} state={state} />
        </div>
        <div className="dl-scene-dim" />
      </div>
      <div className="dl-scene-body">
        <div className="dl-scene-words">
          <h1 className="dl-scene-title dl-font-display">{title}</h1>
          {line ? <p className="dl-scene-line">{line}</p> : null}
        </div>
        {control ? <div className="dl-scene-control">{control}</div> : null}
      </div>
    </header>
  );
}
