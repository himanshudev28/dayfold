import React from "react";
import type { SceneMotif } from "../SceneBanner";
import { Cut, Part } from "./cutpart";
import "./practice.css";

/* Practice: a terrace at sunrise, a mat rolled out, a tulsi pot and a brass bell. */

/* Openings in the parapet, every 34px along the strip */
const ARCHES = Array.from({ length: 35 }, (_, i) => `M${12 + i * 34} 38V27q7-10 14 0v11z`).join("");

function Terrace() {
  return (
    <svg className="dl-practice-set" width="1200" height="64" viewBox="0 0 1200 64">
      <path d="M0 14H1200V40H0Z" className="dl-practice-wall" />
      <path d={ARCHES} className="dl-practice-shadow" />
      <path d="M0 9H1200V17H0Z" className="dl-practice-cap" />
      <path d="M0 40H1200V64H0Z" className="dl-practice-floor" />
      <path d="M0 40H1200V43H0Z" fill="#0b1030" opacity="0.18" />
      <path d="M0 52H1200M760 40L744 52M880 40L870 52M1000 40V52M1120 40L1130 52M820 52L802 64M960 52L954 64M1100 52L1108 64" className="dl-practice-joint" />
    </svg>
  );
}

function Mat() {
  return (
    <svg className="dl-practice-set" width="190" height="34" viewBox="0 0 190 34">
      <Cut d="M30 4H178L186 28H18Z" c="dl-practice-mat" dx={2} dy={4} />
      <path d="M37 8H172L177 24H29Z" className="dl-practice-matline" />
      <path d="M92 16q9-9 18 0q-9 9-18 0z" className="dl-practice-rose" />
      <path d="M179 6l8 1M182 13l7 1M184 20l7 1" className="dl-practice-fringe" />
      <ellipse cx="25" cy="24" rx="18" ry="5" fill="#0b1030" opacity="0.22" />
      <Cut d="M30 4Q10 2 8 17Q8 30 20 28L32 27Z" c="dl-practice-roll" dx={1} dy={2} />
      <path d="M20 28a8 10 0 1 1 1-20a6 8 0 1 1-1 15a3 5 0 1 1 1-9" className="dl-practice-coil" />
    </svg>
  );
}

/* The stone post and beam the bell hangs from, with a marigold string. */
function Post() {
  return (
    <svg className="dl-practice-set" width="96" height="240" viewBox="0 0 96 240">
      <g className="dl-practice-upright">
      <Cut d="M78 22H96V240H78Z" c="dl-practice-wall" dx={-4} />
      <path d="M74 206H96V216H74ZM74 40H96V48H74Z" className="dl-practice-cap" />
      </g>
      <Cut d="M24 22H96V32H24Q18 27 24 22Z" c="dl-practice-cap" />
      <g className="dl-practice-upright">
        <Cut d="M58 32H78V52Q72 36 58 32Z" c="dl-practice-wall" dx={-2} dy={2} />
      </g>
      {[28, 36, 68, 76].map((x, i) => (
        <g key={x}>
          <circle cx={x} cy={35 + (i % 2) * 3} r="4.5" className={i % 2 ? "dl-practice-saffron" : "dl-practice-marigold"} />
        </g>
      ))}
    </svg>
  );
}

/* Tulsi in its raised stone planter, with a niche for the lamp. */
function Planter() {
  return (
    <svg className="dl-practice-set" width="60" height="64" viewBox="0 0 60 64">
      <ellipse cx="33" cy="60" rx="28" ry="4" fill="#0b1030" opacity="0.22" />
      <Cut d="M8 54H52V61H8Z" c="dl-practice-cap" />
      <Cut d="M13 18H47L45 54H15Z" c="dl-practice-pot" />
      <Cut d="M7 10H53V19H7Z" c="dl-practice-cap" />
      <path d="M22 50V36q8-12 16 0v14z" className="dl-practice-shadow" />
      <path d="M13 23H47M15 53H45" className="dl-practice-joint" />
    </svg>
  );
}

const SPRIG = "M0 0q-10-2-11-11q10 0 11 11zM0-9q10-2 11-11q-10 0-11 11zM0-18q-9-2-9-10q9 1 9 10zM0-24q-5-8 2-13q6 7-2 13z";
/* What a phone keeps under the sun or moon: a small tulsi pot. */
function SmallTulsi() {
  return (
    <svg className="dl-practice-set dl-practice-small" width="48" height="44" viewBox="0 0 48 44">
      <ellipse cx="26" cy="41" rx="19" ry="3" fill="#0b1030" opacity="0.22" />
      <path d="M24 24V10" className="dl-practice-stalk" />
      <path d={SPRIG} className="dl-practice-leaf" transform="translate(24 25) scale(0.6)" />
      <Cut d="M12 27H36L33 41H15Z" c="dl-practice-pot" dx={2} dy={2} />
      <Cut d="M9 22H39V28H9Z" c="dl-practice-cap" dx={2} dy={2} />
    </svg>
  );
}

const BIRD = "M1 7Q8 0 12 7Q16 0 23 5Q16 5 12 11Q8 6 1 7Z";

const BIRDS = [
  { right: 300, top: 40, size: 1, seconds: 17, delay: -4 },
  { right: 262, top: 58, size: 0.75, seconds: 21, delay: -12 },
  { right: 150, top: 30, size: 0.65, seconds: 19, delay: -8 },
];

export const PracticeMotif: SceneMotif = () => (
  <>
    {BIRDS.map((b, i) => (
      <Part key={b.right} name="dl-practice-bird" w={24} h={14} right={b.right} top={b.top} seconds={b.seconds} delay={b.delay} wide far={b.right + 24 + 70 > 320} lift={i === 0}>
        <path d={BIRD} className="dl-practice-birdshape" transform={`translate(${12 * (1 - b.size)} 0) scale(${b.size})`} />
      </Part>
    ))}
    <Terrace />
    <div style={{ position: "absolute", right: 130, bottom: 0 }} data-wide>
      <Mat />
    </div>
    {/* a brass water pot beside the mat */}
    <svg className="dl-practice-set" width="34" height="38" viewBox="0 0 34 38" style={{ right: 94, bottom: 12 }} data-wide>
      <ellipse cx="19" cy="34" rx="15" ry="3.5" fill="#0b1030" opacity="0.22" />
      <Cut d="M11 8H23L21 13Q32 17 31 26Q29 35 17 35T3 26Q2 17 13 13Z" c="dl-practice-brass" />
      <path d="M9 5H25V9H9Z" className="dl-practice-brass" />
      <path d="M6 22Q17 27 28 22" className="dl-practice-engrave" />
    </svg>
    <div style={{ position: "absolute", right: 0, bottom: 0 }}>
      <Post />
    </div>
    <div style={{ position: "absolute", right: 10, bottom: 16 }} data-wide>
      <Planter />
    </div>
    <SmallTulsi />
    <Part name="dl-practice-sprig" w={34} h={42} right={31} bottom={68} origin="17px 42px" seconds={4.4} wide lift>
      <path d="M17 42V10" className="dl-practice-stalk" />
      <path d={SPRIG} className="dl-practice-leaf" transform="translate(17 40)" />
    </Part>
    <Part name="dl-practice-sprig" w={34} h={42} right={17} bottom={66} origin="17px 42px" seconds={5.3} delay={-2} wide>
      <g transform="rotate(16 17 42)">
        <path d="M17 42V14" className="dl-practice-stalk" />
        <path d={SPRIG} className="dl-practice-leaf2" transform="translate(17 42) scale(0.85)" />
      </g>
    </Part>
    <Part name="dl-practice-flame" w={20} h={22} right={30} bottom={30} origin="10px 16px" seconds={1.3} wide>
      <g className="dl-practice-lit">
        <circle cx="10" cy="11" r="9" fill="#ffc04d" opacity="0.3" />
      </g>
      <path d="M10 5q5 6 0 10q-5-4 0-10z" fill="#ffd45e" />
      <path d="M4 15H16Q14 20 10 20T4 15Z" className="dl-practice-brass" />
    </Part>
    <Part name="dl-practice-bell" w={32} h={86} right={32} bottom={122} origin="16px 0" seconds={2.8} lift>
      <path d="M16 0V44" className="dl-practice-chain" />
      <Cut d="M16 42Q26 42 26 56Q26 66 31 70H1Q6 66 6 56Q6 42 16 42Z" c="dl-practice-brass" />
      <path d="M7 60H25" className="dl-practice-engrave" />
      <circle cx="16" cy="74" r="4" className="dl-practice-brass" />
      <path d="M16 78V86" className="dl-practice-chain" />
    </Part>
  </>
);
