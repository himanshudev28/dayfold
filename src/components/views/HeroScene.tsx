"use client";

import { scrollBehavior } from "@/components/shared/announce";
import React, { useRef, useState } from "react";
import { Cloud, CloudRain, Moon, MoonStar, Sun, Sunrise, Sunset } from "lucide-react";
import { formatTimeHHMMSS, usePlanner } from "@/lib/store";
import { useNow } from "@/lib/useNow";
import { formatDayMonth, formatWeekday, weekdayIndex } from "@/lib/dates";
import { TONE_HEX } from "@/lib/seed";
import { greetingAt, sceneAt } from "@/lib/scene";
import { formatClock, formatDuration, getDayStatus } from "@/lib/schedule";
import { CalendarEvent, SceneMode, ScheduleBlock } from "@/lib/types";
import { triggerBurst } from "@/components/shared/ConfettiBurst";

const SCENE_CONFIG: Record<
  SceneMode,
  {
    sky: [string, string];
    hills: [string, string, string, string, string];
    sunLayers: [string, string, string];
    sunY: number;
    sunX: number;
    showStars: boolean;
    weatherLabel: string;
    activeBlockId: string;
    dialHour: number;
  }
> = {
  dawn: {
    sky: ["#ff8da8", "#ffd4b8"],
    hills: ["#e888a8", "#9e7cc4", "#6e73c6", "#5161b8", "#3d56cc"],
    sunLayers: ["#fff4e0", "#ffd59e", "#ffa25c"],
    sunY: 265,
    sunX: 520,
    showStars: true,
    weatherLabel: "11° crisp",
    activeBlockId: "b1",
    dialHour: 7.25,
  },
  day: {
    sky: ["#6cc0ff", "#dff3ff"],
    hills: ["#ffd86b", "#8fe3a0", "#2fc4a4", "#1d9be0", "#2f53db"],
    sunLayers: ["#fff6c8", "#ffe07a", "#ffbf3a"],
    sunY: 142,
    sunX: 545,
    showStars: false,
    weatherLabel: "14° clear",
    activeBlockId: "b4",
    dialHour: 13.25,
  },
  dusk: {
    sky: ["#3d44a8", "#e87886"],
    hills: ["#f3935c", "#a8529e", "#63429c", "#3e3788", "#2d399c"],
    sunLayers: ["#ffe7c2", "#ffb86e", "#f7764f"],
    sunY: 265,
    sunX: 690,
    showStars: true,
    weatherLabel: "12° breezy",
    activeBlockId: "b7",
    dialHour: 18.5,
  },
  night: {
    sky: ["#0b1335", "#1c2b6b"],
    hills: ["#2a3c7c", "#1f376e", "#1a3062", "#152554", "#101b42"],
    sunLayers: ["#eef2ff", "#dce4ff", "#c3d0ff"],
    sunY: 138,
    sunX: 615,
    showStars: true,
    weatherLabel: "8° starry",
    activeBlockId: "b8",
    dialHour: 21.65,
  },
};

function arcPoint(cx: number, cy: number, r: number, hour: number) {
  // 00 bottom (90°), 06 left (180°), 12 top (270°), 18 right (360°)
  const angleDeg = ((hour - 12) / 24) * 360 - 90;
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: +(cx + r * Math.cos(rad)).toFixed(2),
    y: +(cy + r * Math.sin(rad)).toFixed(2),
  };
}

function describeArc(cx: number, cy: number, r: number, startH: number, endH: number) {
  const start = arcPoint(cx, cy, r, startH);
  const end = arcPoint(cx, cy, r, endH);
  const delta = ((endH - startH) % 24 + 24) % 24;
  const large = delta > 12 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

/**
 * Today's timed calendar events in the shape of blocks, so that they count as
 * part of the day. They carry no length: each is an hour, as in the Calendar.
 */
export function todaysEvents(events: CalendarEvent[], todayKey: string): ScheduleBlock[] {
  return events.flatMap((e) => {
    if (e.date !== todayKey || !e.time) return [];
    const [h, m] = e.time.split(":").map(Number);
    const startMin = h * 60 + m;
    return {
      id: e.id,
      title: e.title,
      startMin,
      durationMin: Math.min(60, 24 * 60 - startMin),
      subtitle: "Calendar",
      tone: e.tone,
      category: e.category,
      done: e.done,
    };
  });
}

const CORAL = "#e5486a";

interface DialReadout {
  eyebrow: string;
  color: string;
  title: string;
  main: string;
  sub: string;
  isLive?: boolean;
  progress?: number;
  block?: ScheduleBlock; // opened when the readout is clicked
}

function blockReadout(block: ScheduleBlock, nowMin: number): DialReadout {
  const start = block.startMin;
  const end = start + block.durationMin;
  if (nowMin >= start && nowMin < end) {
    return {
      eyebrow: "NOW",
      isLive: true,
      color: CORAL,
      title: block.title,
      main: formatDuration(end - nowMin),
      sub: `left · until ${formatClock(end)}`,
      progress: Math.max(0.05, (nowMin - start) / block.durationMin),
      block,
    };
  }
  const isDone = Boolean(block.done) || end <= nowMin;
  return {
    eyebrow: isDone ? "DONE" : "UP NEXT",
    color: isDone ? "#0e9f6e" : TONE_HEX[block.tone],
    title: block.title,
    main: formatDuration(block.durationMin),
    sub: `${formatClock(start)}–${formatClock(end)}`,
    block,
  };
}

function freeTimeReadout(next: ScheduleBlock | undefined, nowMin: number): DialReadout {
  if (!next) {
    return {
      eyebrow: "FREE TIME",
      color: CORAL,
      title: "Nothing else planned",
      main: formatDuration(24 * 60 - nowMin),
      sub: "left in the day",
    };
  }
  return {
    eyebrow: "FREE TIME",
    color: CORAL,
    title: `${next.title} next`,
    main: formatDuration(next.startMin - nowMin),
    sub: `starts ${formatClock(next.startMin)}`,
    block: next,
  };
}

const TREES = [
  { x: 72.5, y: 467.9, s: 0.91, shape: "pine", c: "#7c5cff", d: "0s" },
  { x: 303.9, y: 443.0, s: 1.14, shape: "oval", c: "#ff6b6b", d: "-0.7s" },
  { x: 524.5, y: 476.9, s: 0.76, shape: "round", c: "#ffb020", d: "-1.4s" },
  { x: 758.6, y: 465.0, s: 1.05, shape: "pine", c: "#22b864", d: "-2.1s" },
  { x: 1000.3, y: 445.1, s: 1.19, shape: "oval", c: "#ff8fc7", d: "-2.8s" },
  { x: 1233.5, y: 448.8, s: 0.87, shape: "round", c: "#7c5cff", d: "-3.5s" },
];


/* These two tick by themselves, so the rest of the scene does not have to */
function HeroClock() {
  const time = formatTimeHHMMSS(useNow(1000));
  return (
    <span suppressHydrationWarning>
      {time.slice(0, 5)}
      <span className="opacity-60">{time.slice(5)}</span>
    </span>
  );
}

/** A line under the greeting that takes turns every nine seconds. */
function CalmLine({ lines, hovering }: { lines: string[]; hovering: boolean }) {
  const now = useNow(9000);
  // By the local time of day, so the built page and the browser pick the same line
  const seconds = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const index = Math.floor(seconds / 9) % lines.length;
  return (
    <p className="mt-3 min-h-[44px] sm:min-h-[22px] text-[14.5px] text-white/92">
      <span key={hovering ? "hover" : index} className="anim-in block">
        {hovering ? "Click the arc to open & edit this block." : lines[index]}
      </span>
    </p>
  );
}

export function HeroScene() {
  const {
    state,
    cycleWeather,
    setCloseDayOpen,
    setSelectedBlockId,
    setActiveView,
    todayKey,
    greetName,
  } = usePlanner();
  const now = useNow(60 * 1000);
  const sectionRef = useRef<HTMLElement>(null);
  const [hoveredBlockId, setHoveredBlockId] = useState<string | null>(null);
  const liveNowMin = now.getHours() * 60 + now.getMinutes();
  // The scene follows the clock. Picking another one is a preview, until the
  // clock moves on to the next scene or the live one is picked again.
  const liveScene = sceneAt(liveNowMin);
  const [preview, setPreview] = useState<{ scene: SceneMode; during: SceneMode } | null>(null);
  const scene = preview?.during === liveScene ? preview.scene : liveScene;
  const cfg = SCENE_CONFIG[scene];

  const todayIdx = weekdayIndex(todayKey);
  const habitsDone = state.habits.filter((h) => h.days[todayIdx] || h.doneToday).length;

  const dialCx = 150;
  const dialCy = 150;
  const dialR = 112;
  const isLive = scene === liveScene;
  const effectiveHour = isLive ? liveNowMin / 60 : cfg.dialHour;
  const nowMin = Math.round(effectiveHour * 60);
  const nowDot = arcPoint(dialCx, dialCy, dialR, effectiveHour);
  const nowLineEnd = arcPoint(dialCx, dialCy, 94.5, effectiveHour);

  const events = todaysEvents(state.calendarEvents, todayKey);
  const plan = [...state.blocks, ...events];
  const live = getDayStatus(plan, liveNowMin);
  const blocksLeft = live.ahead.length;
  const noun = events.length > 0 ? "thing" : "block";
  // An event has no drawer of its own: it is changed in the Calendar
  const openItem = (id: string) =>
    events.some((e) => e.id === id) ? setActiveView("calendar") : setSelectedBlockId(id);

  // A previewed scene is staged, so it always pins a block; the live one is
  // allowed to have no active block (free time).
  const dial = getDayStatus(plan, nowMin);
  const activeBlock =
    dial.current ||
    (isLive ? undefined : state.blocks.find((b) => b.id === cfg.activeBlockId));
  const hoveredBlock = plan.find((b) => b.id === hoveredBlockId);
  const readoutBlock = hoveredBlock || activeBlock;
  const readout = readoutBlock
    ? blockReadout(readoutBlock, nowMin)
    : freeTimeReadout(dial.next, nowMin);
  const nextUpId = activeBlock ? undefined : dial.next?.id;

  const greeting = greetingAt(nowMin);

  const habitsLeft = state.habits.length - habitsDone;
  const calmLines = [
    blocksLeft > 0
      ? `${blocksLeft} ${blocksLeft === 1 ? noun : `${noun}s`} still ahead. The dial shows where each one sits.`
      : "Nothing left on the dial. The rest of the day is yours.",
    "Hover an arc on the dial to see that block.",
    habitsLeft > 0
      ? `${habitsLeft} ${habitsLeft === 1 ? "habit" : "habits"} left to tick. Small ones count.`
      : "Every habit ticked. Lovely work.",
  ];

  const WeatherIcon =
    state.weather === "rain" ? CloudRain : state.weather === "cloudy" ? Cloud : Sun;
  const weatherText =
    state.weather === "rain"
      ? "11° rain"
      : state.weather === "cloudy"
      ? "13° cloudy"
      : cfg.weatherLabel;

  const onMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    const el = sectionRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const my = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    el.style.setProperty("--mx", mx.toFixed(3));
    el.style.setProperty("--my", my.toFixed(3));
  };

  const onMouseLeave = () => {
    const el = sectionRef.current;
    if (!el) return;
    el.style.setProperty("--mx", "0");
    el.style.setProperty("--my", "0");
  };

  const scrollToSection = (id: string) => {
    const target = document.getElementById(id);
    if (target) target.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
  };

  return (
    <section
      ref={sectionRef}
      onMouseMove={onMouseMove}
      onMouseLeave={onMouseLeave}
      className="dl-light relative overflow-hidden rounded-[26px] shadow-[0_24px_50px_-28px_rgba(38,80,214,0.45)] min-h-[430px] flex flex-col justify-between"
    >
      {/* Paper-Cut Layered Landscape SVG — matched to SmartDuke Bezier ridges */}
      <svg
        viewBox="0 0 1396 640"
        preserveAspectRatio="xMidYMax slice"
        className="absolute inset-0 block h-full w-full pointer-events-none select-none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="dlHeroSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={cfg.sky[0]} />
            <stop offset="100%" stopColor={cfg.sky[1]} />
          </linearGradient>
          <filter id="dlPaper" x="-10%" y="-30%" width="120%" height="160%">
            <feDropShadow
              dx="0"
              dy="-6"
              stdDeviation="6"
              floodColor="#0b1030"
              floodOpacity="0.32"
            />
          </filter>
          <filter id="dlLift" x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow
              dx="0"
              dy="4"
              stdDeviation="5"
              floodColor="#0b1030"
              floodOpacity="0.18"
            />
          </filter>
          <radialGradient id="dlSunGlow">
            <stop offset="0%" stopColor={cfg.sunLayers[0]} stopOpacity="0.9" />
            <stop offset="100%" stopColor={cfg.sunLayers[0]} stopOpacity="0" />
          </radialGradient>
          <filter id="dlGrain">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" stitchTiles="stitch" />
            <feColorMatrix values="0 0 0 0 0.1  0 0 0 0 0.1  0 0 0 0 0.2  0 0 0 0.08 0" />
          </filter>
        </defs>

        <rect width="1396" height="640" fill="url(#dlHeroSky)" />

        {/* Stars */}
        {cfg.showStars && (
          <g>
            {[
              [140, 74, 2.5], [270, 118, 1.8], [410, 60, 2.4], [540, 92, 1.9],
              [720, 48, 2.6], [850, 110, 1.7], [980, 68, 2.2], [1120, 128, 2.0],
              [1250, 82, 2.5], [1330, 150, 1.6], [340, 180, 1.5], [910, 175, 1.9],
            ].map(([cx, cy, r], i) => (
              <circle
                key={i}
                cx={cx}
                cy={cy}
                r={r}
                fill="#ffffff"
                className="anim-twinkle"
                style={{ animationDelay: `${i * 0.35}s` }}
              />
            ))}
          </g>
        )}

        {/* Sun / Moon with paper-cut concentric circles + parallax */}
        <g
          style={{
            transform: "translate(calc(var(--mx, 0) * -4.2px), calc(var(--my, 0) * -1.8px))",
            transition: "transform 0.6s cubic-bezier(0.22,1,0.36,1)",
          }}
        >
          <g
            style={{
              transform: `translate(${cfg.sunX}px, ${cfg.sunY}px)`,
              transition: "transform 1.1s cubic-bezier(0.22,1,0.36,1)",
            }}
          >
            <circle r="150" fill="url(#dlSunGlow)" opacity="0.6" />
            {scene !== "night" && (
              <g className="anim-rays" opacity="0.9">
                {Array.from({ length: 14 }).map((_, i) => (
                  <path
                    key={i}
                    d="M-6 -70 L0 -92 L6 -70 Z"
                    fill={cfg.sunLayers[0]}
                    transform={`rotate(${(i * 360) / 14})`}
                    filter="url(#dlLift)"
                  />
                ))}
              </g>
            )}
            <circle r="62" fill={cfg.sunLayers[0]} filter="url(#dlLift)" />
            <circle r="48" fill={cfg.sunLayers[1]} filter="url(#dlLift)" />
            <circle r="34" fill={cfg.sunLayers[2]} filter="url(#dlLift)" />
            {scene === "night" && (
              <circle cx="14" cy="-10" r="30" fill="#101a42" />
            )}
          </g>
        </g>

        {/* Paper clouds */}
        <g
          style={{
            transform: "translate(calc(var(--mx, 0) * -7px), calc(var(--my, 0) * -3px))",
            transition: "transform 0.6s cubic-bezier(0.22,1,0.36,1)",
          }}
          opacity={scene === "night" ? 0.14 : 0.92}
        >
          <g className="anim-drift-a">
            <g transform="translate(260, 90) scale(1.2)" filter="url(#dlLift)">
              <path
                d="M-80 30 C -80 12, -60 4, -44 10 C -38 -12, -4 -20, 12 -4 C 24 -16, 52 -12, 56 8 C 74 6, 86 18, 84 30 Z"
                fill="#ffffff"
              />
              <path
                d="M-54 30 C -52 20, -40 16, -30 20 C -24 6, 0 2, 10 14 C 20 8, 36 12, 38 22 C 48 22, 56 26, 56 30 Z"
                fill="#000"
                opacity="0.04"
              />
            </g>
          </g>
          <g className="anim-drift-b">
            <g transform="translate(1150, 188) scale(0.82)" filter="url(#dlLift)">
              <path
                d="M-80 30 C -80 12, -60 4, -44 10 C -38 -12, -4 -20, 12 -4 C 24 -16, 52 -12, 56 8 C 74 6, 86 18, 84 30 Z"
                fill="#ffffff"
              />
            </g>
          </g>
        </g>

        {/* Balloon & Birds */}
        <g
          style={{
            transform: "translate(calc(var(--mx, 0) * -8.4px), calc(var(--my, 0) * -3.6px))",
            transition: "transform 0.6s cubic-bezier(0.22,1,0.36,1)",
          }}
        >
          <g transform="translate(432, 232)" className="anim-balloon" filter="url(#dlLift)">
            <path d="M0 -30 C 22 -30, 24 -6, 5 10 L -5 10 C -24 -6, -22 -30, 0 -30 Z" fill="#ff5d6c" />
            <path d="M0 -30 C 8 -30, 9 -6, 2 10 L -2 10 C -9 -6, -8 -30, 0 -30 Z" fill="#ffffff" opacity="0.55" />
            <rect x="-5" y="16" width="10" height="8" rx="2" fill="#8a5a3c" />
          </g>
          {scene !== "night" && (
            <g className="anim-birds" stroke="#33427a" strokeWidth="2.4" fill="none" strokeLinecap="round" opacity="0.72">
              <path d="M580 115 q 6 -7 12 0 q 6 -7 12 0" />
              <path d="M602 124 q 6 -7 12 0 q 6 -7 12 0" />
              <path d="M624 133 q 6 -7 12 0 q 6 -7 12 0" />
            </g>
          )}
        </g>

        {/* Hill 1: Golden far ridge */}
        <g
          style={{
            transform: "translate(calc(var(--mx, 0) * -9.8px), calc(var(--my, 0) * -4.2px))",
            transition: "transform 0.6s cubic-bezier(0.22,1,0.36,1)",
          }}
        >
          <path
            d="M-40 984 L-40 289 C 140 289, 140 276, 279 276 C 419 276, 419 295, 558 295 C 698 295, 698 258, 838 258 C 977 258, 977 263, 1117 263 C 1256 263, 1256 272, 1396 272 L1436 272 L1436 984 Z"
            fill={cfg.hills[0]}
            filter="url(#dlPaper)"
          />
        </g>

        {/* Hill 2: Soft green mid ridge + Windmill seated on the right ridge */}
        <g
          style={{
            transform: "translate(calc(var(--mx, 0) * -14.7px), calc(var(--my, 0) * -6.3px))",
            transition: "transform 0.6s cubic-bezier(0.22,1,0.36,1)",
          }}
        >
          <path
            d="M-40 1048 L-40 371 C 116 371, 116 403, 233 403 C 349 403, 349 350, 465 350 C 582 350, 582 409, 698 409 C 814 409, 814 358, 931 358 C 1047 358, 1047 405, 1163 405 C 1280 405, 1280 412, 1396 412 L1436 412 L1436 1048 Z"
            fill={cfg.hills[1]}
            filter="url(#dlPaper)"
          />
          <g transform="translate(1333, 411)" filter="url(#dlLift)">
            <path d="M-7 0 L-4 -58 L4 -58 L7 0 Z" fill="#ffffff" />
            <rect x="-3" y="-20" width="6" height="10" rx="2" fill="#2a97e0" />
            <g transform="translate(0, -58)">
              <g className="anim-mill" style={{ transformOrigin: "0px 0px" }}>
                {[0, 90, 180, 270].map((rot) => (
                  <path
                    key={rot}
                    d="M0 0 L-5 -38 L5 -38 Z"
                    fill="#ffffff"
                    transform={`rotate(${rot})`}
                  />
                ))}
                <circle cx="0" cy="0" r="4" fill="#3c4fd0" />
              </g>
            </g>
          </g>
        </g>

        {/* Hill 3: Teal ridge + swaying colorful trees */}
        <g
          style={{
            transform: "translate(calc(var(--mx, 0) * -19.6px), calc(var(--my, 0) * -8.4px))",
            transition: "transform 0.6s cubic-bezier(0.22,1,0.36,1)",
          }}
        >
          <path
            d="M-40 1106 L-40 469 C 140 469, 140 438, 279 438 C 419 438, 419 474, 558 474 C 698 474, 698 458, 838 458 C 977 458, 977 431, 1117 431 C 1256 431, 1256 467, 1396 467 L1436 467 L1436 1106 Z"
            fill={cfg.hills[2]}
            filter="url(#dlPaper)"
          />
          {TREES.map((t, idx) => (
            <g key={idx} transform={`translate(${t.x}, ${t.y}) scale(${t.s})`} filter="url(#dlLift)">
              <g className="anim-sway" style={{ animationDelay: t.d }}>
                <rect x="-2.5" y="-14" width="5" height="16" rx="2" fill="#7a4a2a" />
                {t.shape === "pine" ? (
                  <path d="M0 -62 L18 -12 L-18 -12 Z" fill={t.c} />
                ) : t.shape === "round" ? (
                  <circle cx="0" cy="-30" r="18" fill={t.c} />
                ) : (
                  <ellipse cx="0" cy="-34" rx="12" ry="24" fill={t.c} />
                )}
              </g>
            </g>
          ))}
        </g>

        {/* Hill 4: Ocean blue ridge */}
        <g
          style={{
            transform: "translate(calc(var(--mx, 0) * -24.5px), calc(var(--my, 0) * -10.5px))",
            transition: "transform 0.6s cubic-bezier(0.22,1,0.36,1)",
          }}
        >
          <path
            d="M-40 1163 L-40 541 C 116 541, 116 531, 233 531 C 349 531, 349 516, 465 516 C 582 516, 582 542, 698 542 C 814 542, 814 528, 931 528 C 1047 528, 1047 548, 1163 548 C 1280 548, 1280 520, 1396 520 L1436 520 L1436 1163 Z"
            fill={cfg.hills[3]}
            filter="url(#dlPaper)"
          />
        </g>

        {/* Hill 5: Foreground royal blue ridge */}
        <path
          d="M-40 680 L-40 598 C 260 582, 480 612, 760 594 C 1040 576, 1240 604, 1436 588 L1436 680 Z"
          fill={cfg.hills[4]}
          filter="url(#dlPaper)"
        />

        {/* Rain overlay */}
        {state.weather === "rain" && (
          <g stroke="#e0f0ff" strokeWidth="2" strokeLinecap="round" opacity="0.62">
            {Array.from({ length: 30 }).map((_, i) => (
              <line
                key={i}
                x1={(i * 49) % 1396}
                y1={20 + (i % 5) * 45}
                x2={((i * 49) % 1396) - 14}
                y2={56 + (i % 5) * 45}
                style={{
                  animation: `dl-rain ${1 + (i % 4) * 0.16}s linear infinite`,
                  animationDelay: `${(i * 0.11) % 1}s`,
                }}
              />
            ))}
          </g>
        )}
        {/* Subtle paper grain */}
        <rect width="1396" height="640" filter="url(#dlGrain)" opacity="0.45" pointerEvents="none" />
      </svg>

      {/* Top Row: Live eyebrow + Clock/Weather pill */}
      <div className="relative z-10 flex items-center justify-between gap-2 px-6 pt-6 md:px-8 md:pt-7">
        <div className="flex items-center gap-1.5 sm:gap-2 whitespace-nowrap text-[10.5px] font-semibold uppercase tracking-[0.08em] sm:tracking-[0.16em] text-white/95">
          <span className="dl-dot" />
          <span>
            LIVE · {formatWeekday(todayKey).slice(0, 3)} {formatDayMonth(todayKey)}
          </span>
        </div>

        <button
          type="button"
          onClick={cycleWeather}
          title="Tap to change the weather"
          className="inline-flex shrink-0 items-center gap-1.5 sm:gap-2 rounded-full border border-white/30 bg-white/18 px-3 sm:px-3.5 py-1.5 text-[12.5px] font-semibold text-white backdrop-blur-md transition-all hover:bg-white/28 active:scale-95 cursor-pointer tabular-nums"
        >
          <WeatherIcon
            className={`h-3.5 w-3.5 ${
              state.weather === "clear" ? "text-[#ffe680]" : "text-white"
            }`}
          />
          <HeroClock />
          <span className="whitespace-nowrap opacity-85 text-[11.5px]">· {weatherText}</span>
        </button>
      </div>

      {/* Main Content */}
      <div className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6 px-6 pb-7 pt-2 md:px-8">
        <div className="max-w-[540px] min-w-0">
          <h1 className="dl-font-display text-[54px] sm:text-[68px] leading-[0.98] tracking-[-0.015em] text-white drop-shadow-[0_2px_14px_rgba(14,21,48,0.16)]">
            {greetName ? (
              <>
                <span>{greeting},</span>{" "}
                <br />
                <span className="italic break-words">{greetName}.</span>
              </>
            ) : (
              // A visitor gets the wish on its own, over the same two lines
              <>
                <span>{greeting.split(" ")[0]}</span>{" "}
                <br />
                <span className="italic">{greeting.split(" ")[1]}.</span>
              </>
            )}
          </h1>
          <CalmLine lines={calmLines} hovering={Boolean(hoveredBlock)} />

          {/* 3 Clickable Glassmorphic Stat Tiles */}
          <div className="mt-5 grid grid-cols-3 gap-3 max-w-[492px]">
            {[
              {
                label: "LEFT",
                num: blocksLeft,
                total: plan.length,
                pct: (blocksLeft / Math.max(1, plan.length)) * 100,
                targetId: "today-timeline",
              },
              {
                label: "FOCUS",
                num: state.focusSessionsDone,
                total: state.focusSessionsTotal,
                pct: (state.focusSessionsDone / state.focusSessionsTotal) * 100,
                targetId: "today-focus",
              },
              {
                label: "HABITS",
                num: habitsDone,
                total: state.habits.length,
                pct: (habitsDone / Math.max(1, state.habits.length)) * 100,
                targetId: "today-habits",
              },
            ].map((tile) => (
              <button
                key={tile.label}
                type="button"
                onClick={() => scrollToSection(tile.targetId)}
                className="rounded-2xl border border-white/28 bg-white/14 px-3.5 py-2.5 text-left backdrop-blur-md transition-all hover:bg-white/24 hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer"
              >
                <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/82">
                  {tile.label}
                </div>
                <div className="mt-0.5 flex items-baseline gap-1 text-white">
                  <span className="dl-font-display text-[28px] leading-none">{tile.num}</span>
                  <span className="text-[13px] text-white/75">/ {tile.total}</span>
                </div>
                <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/25">
                  <div
                    className="h-full rounded-full bg-white transition-all duration-500"
                    style={{ width: `${Math.min(100, tile.pct)}%` }}
                  />
                </div>
              </button>
            ))}
          </div>

          {/* Action Row */}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setCloseDayOpen(true)}
              className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-[13px] font-semibold text-[#0e1530] shadow-md transition-transform hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
            >
              <MoonStar className="h-4 w-4" />
              Close the day
            </button>

            <div className="inline-flex items-center gap-1 rounded-full border border-white/28 bg-white/16 p-1 backdrop-blur-md">
              {(
                [
                  { id: "dawn", label: "Dawn", icon: Sunrise },
                  { id: "day", label: "Day", icon: Sun },
                  { id: "dusk", label: "Dusk", icon: Sunset },
                  { id: "night", label: "Night", icon: Moon },
                ] as const
              ).map((sc) => {
                const Icon = sc.icon;
                const active = scene === sc.id;
                const label = sc.id === liveScene ? `${sc.label} (now)` : sc.label;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    aria-label={label}
                    aria-pressed={active}
                    title={label}
                    onClick={() => setPreview({ scene: sc.id, during: liveScene })}
                    className={`flex h-7 w-8 items-center justify-center rounded-full transition-all cursor-pointer ${
                      active
                        ? "bg-white text-[#0e1530] shadow-xs"
                        : "text-white/85 hover:bg-white/18"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Exact Interactive 300×300 Circular 24-Hour Day Dial */}
        <div
          className="relative self-center lg:self-end shrink-0 w-[280px] h-[280px] md:w-[300px] md:h-[300px]"
          onMouseLeave={() => setHoveredBlockId(null)}
        >
          {/* Frosted glass disc backing matching SmartDuke */}
          <div className="absolute inset-[6%] rounded-full border border-white/30 bg-white/12 shadow-[0_30px_80px_-30px_rgba(10,16,48,0.7)] backdrop-blur-xl pointer-events-none" />

          <svg viewBox="0 0 300 300" className="relative h-full w-full overflow-visible">
            {/* Night track (20:00 → 06:00) */}
            <path
              d={describeArc(dialCx, dialCy, dialR, 20, 30)}
              stroke="rgba(10,16,48,0.28)"
              strokeWidth="15"
              fill="none"
            />
            {/* Day track (06:00 → 20:00) */}
            <path
              d={describeArc(dialCx, dialCy, dialR, 6, 20)}
              stroke="rgba(255,255,255,0.18)"
              strokeWidth="15"
              fill="none"
            />

            {/* 24 crisp outer hour ticks cleanly separated from labels */}
            {Array.from({ length: 24 }).map((_, h) => {
              const isMajor = h % 6 === 0;
              const p1 = arcPoint(dialCx, dialCy, 123.5, h);
              const p2 = arcPoint(dialCx, dialCy, isMajor ? 130.5 : 126.5, h);
              return (
                <line
                  key={h}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke="#ffffff"
                  strokeOpacity={isMajor ? 0.9 : 0.4}
                  strokeWidth={isMajor ? "2" : "1.2"}
                  strokeLinecap="round"
                />
              );
            })}

            {/* Hour labels cleanly outside the ring — ZERO overlap */}
            <text x="150" y="295.5" textAnchor="middle" fontSize="11" fontWeight="700" fill="#ffffff" fillOpacity="0.88">
              00
            </text>
            <text x="8.5" y="154" textAnchor="middle" fontSize="11" fontWeight="700" fill="#ffffff" fillOpacity="0.88">
              06
            </text>
            <text x="150" y="12.5" textAnchor="middle" fontSize="11" fontWeight="700" fill="#ffffff" fillOpacity="0.88">
              12
            </text>
            <text x="291.5" y="154" textAnchor="middle" fontSize="11" fontWeight="700" fill="#ffffff" fillOpacity="0.88">
              18
            </text>

            {/* Interactive Block Arcs with wide transparent hit target + halo + hover expand */}
            {plan.map((b) => {
              const startH = b.startMin / 60;
              const endH = (b.startMin + b.durationMin) / 60;
              const isNowActive = b.id === activeBlock?.id;
              const isNextUp = b.id === nextUpId;
              const isHovered = b.id === hoveredBlockId;
              const isDone = Boolean(b.done) || b.startMin + b.durationMin <= nowMin;
              const color =
                isDone && !isNowActive && !isHovered
                  ? "rgba(255,255,255,0.75)"
                  : TONE_HEX[b.tone];
              const fullD = describeArc(dialCx, dialCy, dialR, startH, endH);
              return (
                <g
                  key={b.id}
                  style={{ cursor: "pointer" }}
                  onMouseEnter={() => setHoveredBlockId(b.id)}
                  onMouseLeave={() => setHoveredBlockId(null)}
                  onClick={(e) => {
                    openItem(b.id);
                    triggerBurst(e, b.title, 740);
                  }}
                >
                  <title>{`${b.title} (${formatClock(b.startMin)}–${formatClock(b.startMin + b.durationMin)}) · Tap to open`}</title>
                  {/* Generous transparent hit target */}
                  <path d={fullD} stroke="transparent" strokeWidth="29" fill="none" />
                  {/* Glowing breathing halo on active or hovered block */}
                  {isNextUp && !isHovered && (
                    <path
                      d={fullD}
                      stroke="#ffffff"
                      strokeWidth="21"
                      strokeOpacity="0.38"
                      fill="none"
                      strokeLinecap="round"
                    />
                  )}
                  {(isNowActive || isHovered) && (
                    <path
                      d={fullD}
                      stroke={TONE_HEX[b.tone]}
                      strokeWidth="27"
                      strokeOpacity="0.35"
                      fill="none"
                      strokeLinecap="round"
                      className="dl-breathe"
                    />
                  )}
                  <path
                    d={fullD}
                    stroke={color}
                    strokeWidth={isHovered ? "20" : "15"}
                    strokeLinecap="round"
                    fill="none"
                    style={{ transition: "stroke-width 0.2s ease, stroke 0.2s ease" }}
                  />
                </g>
              );
            })}

            {/* Radial dashed pointer + breathing NOW indicator */}
            <g className="pointer-events-none">
              <line
                x1={dialCx}
                y1={dialCy}
                x2={nowLineEnd.x}
                y2={nowLineEnd.y}
                stroke="#ffffff"
                strokeOpacity="0.5"
                strokeWidth="1.5"
                strokeDasharray="2 4"
                strokeLinecap="round"
              />
              <circle
                cx={nowDot.x}
                cy={nowDot.y}
                r="11"
                fill="#ffffff"
                opacity="0.35"
                className="dl-breathe"
                style={{ transformOrigin: `${nowDot.x}px ${nowDot.y}px` }}
              />
              <circle
                cx={nowDot.x}
                cy={nowDot.y}
                r="6.5"
                fill="#ffffff"
                stroke="#e5486a"
                strokeWidth="3"
              />
            </g>

            {/* Center crisp white readout disc */}
            <circle cx={dialCx} cy={dialCy} r="84" fill="#ffffff" className="pointer-events-none" />
          </svg>

          {/* Dynamic Center Readout (clickable to open active/hovered block!) */}
          <button
            type="button"
            onClick={() => {
              if (readout.block) openItem(readout.block.id);
              else scrollToSection("today-timeline");
            }}
            className="absolute inset-[22%] flex flex-col items-center justify-center rounded-full text-center px-3 cursor-pointer"
          >
            <span
              className="flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.16em]"
              style={{ color: readout.color }}
            >
              {readout.isLive && <span className="dl-live" />}
              {readout.eyebrow}
            </span>
            <span className="mt-1 line-clamp-2 text-[12.5px] font-semibold text-[#0e1530] leading-tight">
              {readout.title}
            </span>
            <span className="dl-font-display mt-1 text-[34px] leading-none text-[#0e1530] tabular-nums whitespace-nowrap">
              {readout.main}
            </span>
            <span className="mt-1 text-[10.5px] text-[#696f82]">{readout.sub}</span>
            {readout.progress !== undefined && readout.block && (
              <span className="mt-2 h-1 w-14 overflow-hidden rounded-full bg-[#e6e9f3]">
                <span
                  className="block h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.round(readout.progress * 100)}%`,
                    background: TONE_HEX[readout.block.tone],
                  }}
                />
              </span>
            )}
          </button>
        </div>
      </div>
    </section>
  );
}
