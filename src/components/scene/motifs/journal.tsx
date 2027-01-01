import React from "react";
import type { SceneMotif } from "../SceneBanner";
import { Cut, Part } from "./cutpart";
import "./journal.css";

/* Journal: a writing desk under a window, leaves drifting past outside. */

const PANEL = "M4 0H320V320H0C6 260 0 214 3 150C6 92 0 50 4 0Z";
const HOLE = "M12 132Q12 120 24 120H152Q164 120 164 132V234H12Z";
const FRAME = "M2 132Q2 110 24 110H152Q174 110 174 132V244H2Z";

function Wall() {
  return (
    <svg className="dl-journal-set" width="320" height="320" viewBox="0 0 320 320">
      <path d={`${PANEL}${HOLE}`} fillRule="evenodd" transform="translate(-5 4)" fill="#0b1030" opacity="0.2" />
      <path d={`${PANEL}${HOLE}`} fillRule="evenodd" className="dl-journal-wall" />
      {/* a tree outside, seen in the lower right of the window */}
      <path d="M112 234Q108 206 126 202Q122 180 146 182Q160 172 164 180V234Z" className="dl-journal-tree" />
      <path d={`${FRAME}${HOLE}`} fillRule="evenodd" className="dl-journal-trim" />
      <path d="M88 120V234M12 168H164" className="dl-journal-bar" />
      <Cut d="M0 240H182V251H0Z" c="dl-journal-trim" />
    </svg>
  );
}

/* The desk: one strip, its right end the banner's right edge. */
function Desk() {
  return (
    <svg className="dl-journal-set" width="1200" height="54" viewBox="0 0 1200 54">
      <path d="M0 8H1200V54H0Z" className="dl-journal-top" />
      <path d="M0 8H1200V12H0Z" className="dl-journal-edge" />
      <path d="M0 40H1200V54H0Z" className="dl-journal-front" />
      <path d="M760 22H900M960 31H1010M1080 20H1130M820 34H870" className="dl-journal-grain" />
    </svg>
  );
}

/* The open notebook and its pen. */
function Notebook() {
  return (
    <svg className="dl-journal-set" width="170" height="54" viewBox="0 0 170 54">
      <Cut d="M12 44L24 10Q48 3 66 12Q86 3 112 9L122 43Q92 37 68 47Q44 38 12 44Z" c="dl-journal-cover" dy={5} />
      <Cut d="M18 39L28 9Q48 3 66 12L68 42Q44 33 18 39Z" c="dl-journal-paper" dx={1} dy={2} />
      <path d="M66 12Q86 3 108 8L116 38Q92 32 68 42Z" className="dl-journal-paper" />
      <path d="M31 16Q46 12 59 18M29 22Q46 18 60 24M26 28Q42 24 52 28M74 18Q88 11 103 14M76 24Q90 17 105 21M77 30Q86 26 94 27" className="dl-journal-writing" />
      <g transform="rotate(-24 142 30)">
        <Cut d="M122 27H158Q162 30 158 33H122Z" c="dl-journal-blue" />
        <path d="M122 27L112 30L122 33Z" className="dl-journal-gold" />
        <path d="M146 27H150V33H146Z" className="dl-journal-gold" />
      </g>
    </svg>
  );
}

function Cup() {
  return (
    <svg className="dl-journal-set" width="54" height="42" viewBox="0 0 54 42">
      <ellipse cx="27" cy="37" rx="25" ry="5" fill="#0b1030" opacity="0.22" />
      <ellipse cx="25" cy="35" rx="24" ry="5" className="dl-journal-paper" />
      <path d="M37 12Q52 9 50 20T35 28" className="dl-journal-handle" />
      <Cut d="M10 7H40L37 29Q36 35 29 35H21Q14 35 13 29Z" c="dl-journal-cup" />
      <ellipse cx="25" cy="7" rx="15" ry="3.5" className="dl-journal-chai" />
      <path d="M11.5 16H38.5L37.8 21H12.2Z" className="dl-journal-paper" />
    </svg>
  );
}

/* The corkboard at the banner's edge, pinned to the wall. */
function Corkboard() {
  return (
    <svg className="dl-journal-set" width="58" height="82" viewBox="0 0 58 82">
      <Cut d="M6 4H52Q55 4 55 7V77Q55 80 52 80H6Q3 80 3 77V7Q3 4 6 4Z" c="dl-journal-cork" dx={-3} />
      <Cut d="M10 12H38V42H10Z" c="dl-journal-paper" dx={2} dy={2} />
      <path d="M13 36L23 22L29 31L32 28L35 36Z" className="dl-journal-tree" />
      <Cut d="M24 46L49 43L52 70L27 73Z" c="dl-journal-note" dx={2} dy={2} />
      <path d="M31 54L44 52M32 60L42 59" className="dl-journal-writing" />
      <circle cx="24" cy="13" r="2.5" className="dl-journal-red" />
      <circle cx="37" cy="46" r="2.5" className="dl-journal-red" />
    </svg>
  );
}

const LEAF = "M2 8Q10 -1 19 6Q11 15 2 8Z";
const STEAM = "M8 38C-1 30 16 24 8 16C3 11 7 6 10 2";

export const JournalMotif: SceneMotif = () => (
  <>
    <Part name="dl-journal-leaf" w={21} h={15} right={256} bottom={166} seconds={12} delay={-2} wide lift>
      <path d={LEAF} className="dl-journal-leafa" />
    </Part>
    <Part name="dl-journal-leaf" w={21} h={15} right={210} bottom={138} seconds={15} delay={-8} wide lift>
      <path d={LEAF} className="dl-journal-leafb" />
    </Part>
    <Part name="dl-journal-leaf" w={21} h={15} right={180} bottom={172} seconds={10} delay={-6} wide>
      <path d={LEAF} className="dl-journal-leafc" />
    </Part>
    <div style={{ position: "absolute", right: 0, bottom: 0 }} data-wide>
      <Wall />
    </div>
    <div style={{ position: "absolute", right: 10, bottom: 104 }} data-wide>
      <Corkboard />
    </div>
    <Desk />
    <div style={{ position: "absolute", right: 132, bottom: 2 }} data-wide>
      <Notebook />
    </div>
    <Part name="dl-journal-ribbon" w={12} h={30} right={230} bottom={0} origin="6px 0" seconds={4} wide>
      <path d="M3 0H10L9 28L6 22L2 27Z" className="dl-journal-red" />
    </Part>
    <div style={{ position: "absolute", right: 14, bottom: 10 }}>
      <Cup />
    </div>
    {[0, 1, 2].map((i) => (
      <Part key={i} name="dl-journal-steam" w={18} h={40} right={44 - i * 10} bottom={50 + (i % 2) * 4} seconds={4.2} delay={-i * 1.4 - 0.1} lift={i === 0}>
        <path d={STEAM} className="dl-journal-wisp" />
      </Part>
    ))}
    {/* the plant on the sill's right, beyond the window */}
    <svg className="dl-journal-set" width="54" height="44" viewBox="0 0 54 44" style={{ right: 84, bottom: 30 }} data-wide>
      <Cut d="M12 14H44L39 42H17Z" c="dl-journal-pot" />
      <path d="M9 9H47V16H9Z" className="dl-journal-potrim" />
    </svg>
    <Part name="dl-journal-sprig" w={50} h={68} right={96} bottom={63} origin="25px 66px" seconds={5.5} wide lift>
      <path d="M25 66Q22 38 10 20" className="dl-journal-stalk" />
      <Cut d="M10 22Q-4 12 6 0Q20 6 10 22Z" c="dl-journal-leafg" dx={2} dy={2} />
      <Cut d="M19 42Q0 42 2 28Q18 26 19 42Z" c="dl-journal-leafh" dx={2} dy={2} />
    </Part>
    <Part name="dl-journal-sprig" w={50} h={56} right={74} bottom={63} origin="16px 54px" seconds={6.8} delay={-3} wide>
      <path d="M16 54Q20 32 34 18" className="dl-journal-stalk" />
      <Cut d="M33 20Q30 2 46 2Q50 18 33 20Z" c="dl-journal-leafh" dx={2} dy={2} />
      <Cut d="M22 38Q38 24 48 38Q36 48 22 38Z" c="dl-journal-leafg" dx={2} dy={2} />
    </Part>
  </>
);
