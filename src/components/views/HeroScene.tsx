"use client";

import { scrollBehavior } from "@/components/shared/announce";
import React, { useEffect, useRef, useState } from "react";
import { Cloud, CloudMoon, CloudMoonRain, CloudRain, Moon, MoonStar, Sun, Sunrise, Sunset } from "lucide-react";
import { formatTimeHHMMSS, usePlanner } from "@/lib/store";
import { useNow } from "@/lib/useNow";
import { formatDayMonth, formatMonth, formatWeekday, weekdayIndex } from "@/lib/dates";
import { TONE_HEX } from "@/lib/seed";
import { greetingAt, heroLines, sceneAt, sunSpot } from "@/lib/scene";
import { formatClock, formatDuration, getDayStatus, todaysEvents } from "@/lib/schedule";
import { SceneMode, ScheduleBlock } from "@/lib/types";
import { triggerBurst } from "@/components/shared/ConfettiBurst";

const SCENE_CONFIG: Record<
  SceneMode,
  {
    sky: [string, string];
    hills: [string, string, string, string, string];
    sunLayers: [string, string, string];
    cloud: string;
    weatherLabel: string;
    activeBlockId: string;
    dialHour: number;
  }
> = {
  dawn: {
    sky: ["#ff9fc2", "#ffe0b8"],
    hills: ["#ffd09a", "#ff9db4", "#c88ae8", "#7d8df2", "#4b5cd6"],
    sunLayers: ["#fff4e0", "#ffd59e", "#ffa25c"],
    cloud: "#ffd2c6",
    weatherLabel: "crisp",
    activeBlockId: "b1",
    dialHour: 7.25,
  },
  day: {
    sky: ["#6cc0ff", "#dff3ff"],
    hills: ["#ffd86b", "#8fe3a0", "#2fc4a4", "#2a97e0", "#3c4fd0"],
    sunLayers: ["#fff6c8", "#ffe07a", "#ffbf3a"],
    cloud: "#ffffff",
    weatherLabel: "clear",
    activeBlockId: "b4",
    dialHour: 13.25,
  },
  dusk: {
    sky: ["#5a48c8", "#ff9a72"],
    hills: ["#ffbf6e", "#ff7b8e", "#de5fae", "#8f4fc0", "#47348f"],
    sunLayers: ["#ffe7c2", "#ffb86e", "#f7764f"],
    cloud: "#ffd2c6",
    weatherLabel: "breezy",
    activeBlockId: "b7",
    dialHour: 18.5,
  },
  night: {
    sky: ["#0b1336", "#2d3f8f"],
    hills: ["#4656b8", "#2f6aa8", "#563f9e", "#203f78", "#141d4c"],
    sunLayers: ["#eef2ff", "#dce4ff", "#c3d0ff"],
    cloud: "#8b98d8",
    weatherLabel: "starry",
    activeBlockId: "b8",
    dialHour: 21.65,
  },
};

const SCENE_ICONS = { dawn: Sunrise, day: Sun, dusk: Sunset, night: Moon };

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

const CORAL = "#e5486a";

interface DialReadout {
  eyebrow: string;
  color: string;
  title: string;
  main: string;
  sub: string;
  progress?: number;
  block?: ScheduleBlock; // opened when the readout is clicked
}

function blockReadout(block: ScheduleBlock, nowMin: number): DialReadout {
  const start = block.startMin;
  const end = start + block.durationMin;
  if (nowMin >= start && nowMin < end) {
    return {
      eyebrow: "Now",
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
    eyebrow: isDone ? "Done" : "Up next",
    color: isDone ? "#0e9f6e" : TONE_HEX[block.tone],
    title: block.title,
    main: formatDuration(block.durationMin),
    sub: `${formatClock(start)}–${formatClock(end)}`,
    block,
  };
}

function freeTimeReadout(next: ScheduleBlock | undefined, nowMin: number, planned: number): DialReadout {
  const free = { eyebrow: "Free time", color: "var(--dl-primary)" };
  if (!next) {
    return planned
      ? { ...free, title: "All done for today", main: "—", sub: "Time to rest" }
      : { ...free, title: "Nothing planned today", main: "—", sub: "The day is yours" };
  }
  return {
    ...free,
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

const NEAR_TREES = [
  { x: 190, y: 532, s: 0.72, shape: "round", c: "#2fc4a4", d: "-0.4s" },
  { x: 420, y: 521, s: 1.02, shape: "pine", c: "#ff8fc7", d: "-1.1s" },
  { x: 655, y: 540, s: 0.68, shape: "oval", c: "#ffb020", d: "-1.8s" },
  { x: 880, y: 532, s: 0.95, shape: "round", c: "#ff6b6b", d: "-2.5s" },
  { x: 1120, y: 545, s: 0.74, shape: "pine", c: "#7c5cff", d: "-3.2s" },
  { x: 1345, y: 526, s: 0.9, shape: "oval", c: "#22b864", d: "-3.9s" },
];

// Fixed spots, so the built page and the browser draw the same sky
const STARS = Array.from({ length: 60 }, (_, i) => ({
  x: (i * i * 73 + i * 211 + 61) % 1396,
  y: (i * i * i * 7 + i * 97 + 23) % 340,
  r: 2.4 + ((i * 7) % 5) * 0.7,
  delay: ((i * 13) % 30) / 10,
}));

const CLOUD =
  "M-80 30 C -80 12, -60 4, -44 10 C -38 -12, -4 -20, 12 -4 C 24 -16, 52 -12, 56 8 C 74 6, 86 18, 84 30 Z";

/** Something that crosses the whole scene and comes round again. It starts, and rests, at home. */
function crossing(home: number, seconds: number): React.CSSProperties {
  return {
    "--from": `${-160 - home}px`,
    "--to": `${1560 - home}px`,
    animationDuration: `${seconds}s`,
    animationDelay: `${-(((home + 160) / 1720) * seconds).toFixed(2)}s`,
  } as React.CSSProperties;
}

/** A ridge that rises and settles a little, each at its own pace. */
const breath = (seconds: number, delay: number): React.CSSProperties => ({
  animationDuration: `${seconds}s`,
  animationDelay: `${delay}s`,
});

function Tree({ t }: { t: (typeof TREES)[number] }) {
  return (
    <g transform={`translate(${t.x}, ${t.y}) scale(${t.s})`} filter="url(#dlLift)">
      <g data-hop>
        <g className="dl-hero-sway" style={{ animationDelay: t.d }}>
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
    </g>
  );
}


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
function CalmLine({ lines }: { lines: string[] }) {
  const now = useNow(9000);
  // By the local time of day, so the built page and the browser pick the same line
  const seconds = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const line = lines[Math.floor(seconds / 9) % lines.length];
  return (
    <p className="mt-3 min-h-[51px] max-w-[440px] text-[17px] font-medium leading-normal text-white [clip-path:inset(-14px_-14px_0)] [text-shadow:0_1px_12px_rgba(10,16,48,0.45)] sm:min-h-[26px]">
      <span key={line} className="dl-hero-line block">
        {line}
      </span>
    </p>
  );
}

/** The wish, each word rising out of its own slot. */
function Greeting({ words }: { words: { text: string; italic?: boolean }[] }) {
  return (
    <h1
      aria-label={words.map((w) => w.text).join(" ")}
      className="dl-font-display mt-5 text-[50px] leading-[0.98] tracking-[-0.015em] text-white [text-shadow:0_2px_30px_rgba(10,16,48,0.3)] sm:mt-6 sm:text-[clamp(44px,calc((100cqw-376px)/7.9),68px)]"
    >
      {words.map((word, i) => (
        <React.Fragment key={`${word.text}-${i}`}>
          {i > 0 && " "}
          <span aria-hidden="true" className="inline-block max-w-full pb-[0.08em] align-bottom [clip-path:inset(-0.6em_-0.6em_0)]">
            <span
              className={`dl-hero-word inline-block break-words ${word.italic ? "italic" : ""}`}
              style={{ animationDelay: `${0.1 + i * 0.09}s` }}
            >
              {word.text}
            </span>
          </span>
        </React.Fragment>
      ))}
    </h1>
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

  // Its scenery keeps the browser busy, so it holds still while scrolled away
  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const seen = new IntersectionObserver((entries) => {
      el.toggleAttribute("data-offscreen", !entries[entries.length - 1].isIntersecting);
    });
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  const todayIdx = weekdayIndex(todayKey);
  const habitsDone = state.habits.filter((h) => h.days[todayIdx] || h.doneToday).length;

  const dialCx = 150;
  const dialCy = 150;
  const dialR = 112;
  const isLive = scene === liveScene;
  const effectiveHour = isLive ? liveNowMin / 60 : cfg.dialHour;
  const nowMin = Math.round(effectiveHour * 60);
  const nowDot = arcPoint(dialCx, dialCy, dialR, effectiveHour);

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
    : freeTimeReadout(dial.next, nowMin, plan.length);
  const nextUpId = activeBlock ? undefined : dial.next?.id;

  const greeting = greetingAt(nowMin);

  const calmLines = heroLines({
    left: blocksLeft,
    planned: plan.length,
    noun,
    habits: state.habits.length,
    habitsLeft: state.habits.length - habitsDone,
  });
  // The greeting over one line where it fits; a visitor gets the wish on its own
  const [first, second] = greeting.split(" ");
  const words = greetName
    ? [
        { text: first },
        { text: `${second},` },
        ...greetName.split(" ").map((part, i, all) => ({
          text: i === all.length - 1 ? `${part}.` : part,
          italic: true,
        })),
      ]
    : [{ text: first }, { text: `${second}.`, italic: true }];

  const sun = sunSpot(effectiveHour);
  const rain = state.weather === "rain";
  const overcast = rain || state.weather === "cloudy";
  const night = scene === "night";
  const WeatherIcon = rain
    ? night ? CloudMoonRain : CloudRain
    : overcast
    ? night ? CloudMoon : Cloud
    : SCENE_ICONS[scene];
  const weatherText = rain ? "rain" : overcast ? "cloudy" : cfg.weatherLabel;

  // A click on the open scene: confetti, and the nearest piece of scenery hops
  const onSceneClick = (e: React.MouseEvent<HTMLElement>) => {
    const hit = e.target as Element;
    if (hit.closest("button, a, [data-no-burst]")) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    triggerBurst({ clientX: e.clientX, clientY: e.clientY }, "");
    let nearest: Element | undefined;
    let best = Infinity;
    sectionRef.current?.querySelectorAll("[data-hop]").forEach((el) => {
      const r = el.getBoundingClientRect();
      const d = Math.hypot(r.x + r.width / 2 - e.clientX, r.y + r.height / 2 - e.clientY);
      if (d < best) [best, nearest] = [d, el];
    });
    nearest?.animate(
      [
        { transform: "translateY(0) rotate(0deg)" },
        { transform: "translateY(-16px) rotate(-4deg)", offset: 0.4 },
        { transform: "translateY(0) rotate(0deg)" },
      ],
      { duration: 600, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" },
    );
  };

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
      onClick={onSceneClick}
      className="dl-light dl-hero @container relative flex min-h-[440px] cursor-pointer flex-col overflow-hidden rounded-[28px]"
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
            <feColorMatrix values="0 0 0 0 0.1  0 0 0 0 0.1  0 0 0 0 0.2  0 0 0 0.09 0" />
          </filter>
        </defs>

        <rect width="1396" height="640" fill="url(#dlHeroSky)" />

        {/* Stars: a full sky at night, a few left at dawn and dusk */}
        {scene !== "day" && !overcast && (
          <g fill="#ffffff">
            {STARS.slice(0, night ? 60 : 12).map(({ x, y, r, delay }) => (
              <path
                key={`${x}-${y}`}
                d={`M${x} ${y - r} Q${x} ${y} ${x + r} ${y} Q${x} ${y} ${x} ${y + r} Q${x} ${y} ${x - r} ${y} Q${x} ${y} ${x} ${y - r}Z`}
                className="dl-hero-star"
                style={{ animationDelay: `${delay}s` }}
              />
            ))}
          </g>
        )}

        {/* Sun / Moon with paper-cut concentric circles + parallax; it moves with the hour */}
        <g
          style={{
            transform: "translate(calc(var(--mx, 0) * -4.2px), calc(var(--my, 0) * -1.8px))",
            transition: "transform 0.6s cubic-bezier(0.22,1,0.36,1)",
          }}
        >
          <g
            className="dl-hero-orb"
            style={{
              ["--sun-x" as string]: `${sun.x}px`,
              ["--sun-y" as string]: `${sun.y}px`,
              transition: "transform 1.4s cubic-bezier(0.22,1,0.36,1), opacity 0.8s",
              opacity: rain ? 0.2 : overcast ? 0.5 : 1,
            }}
          >
            <g data-hop>
              <g className="dl-hero-sun">
                <circle r="150" fill="url(#dlSunGlow)" opacity="0.6" />
                {!night && (
                  <g className="anim-rays" opacity="0.9" style={{ animationDuration: "40s" }}>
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
                {night && <circle cx="14" cy="-10" r="30" fill="#1b2860" />}
              </g>
            </g>
          </g>
        </g>

        {/* Greyer sky under cloud or rain */}
        <rect
          width="1396"
          height="640"
          fill="#3d4763"
          style={{ opacity: rain ? 0.55 : overcast ? 0.34 : 0, transition: "opacity 0.8s" }}
        />

        {/* Paper clouds, crossing the sky */}
        <g
          style={{
            transform: "translate(calc(var(--mx, 0) * -7px), calc(var(--my, 0) * -3px))",
            transition: "transform 0.6s cubic-bezier(0.22,1,0.36,1)",
          }}
          opacity={night && !overcast ? 0.3 : 0.92}
        >
          {[
            { x: 280, y: 352, k: 1.2, seconds: 140 },
            { x: 1200, y: 336, k: 0.9, seconds: 100 },
            { x: 640, y: 368, k: 0.62, seconds: 120 },
            // The rest gather when it clouds over
            ...(overcast
              ? [
                  { x: 520, y: 70, k: 1.7, seconds: 115 },
                  { x: 950, y: 120, k: 1.4, seconds: 135 },
                  { x: 160, y: 170, k: 1.1, seconds: 105 },
                  { x: 1240, y: 60, k: 1.3, seconds: 125 },
                ]
              : []),
          ].map((c) => (
            <g key={`${c.x}-${c.y}`} className="dl-hero-cross" style={crossing(c.x, c.seconds)}>
              <g transform={`translate(${c.x}, ${c.y}) scale(${c.k})`} filter="url(#dlLift)">
                <g data-hop>
                  <path d={CLOUD} fill={overcast ? (night ? "#6c76a0" : "#aab2c8") : cfg.cloud} />
                </g>
              </g>
            </g>
          ))}
        </g>

        {/* Balloon & Birds */}
        <g
          style={{
            transform: "translate(calc(var(--mx, 0) * -8.4px), calc(var(--my, 0) * -3.6px))",
            transition: "transform 0.6s cubic-bezier(0.22,1,0.36,1)",
          }}
        >
          <g className="dl-hero-cross" style={crossing(470, 95)}>
            <g transform="translate(470, 332)" filter="url(#dlLift)">
              <g data-hop>
                <g className="dl-hero-arrive">
                  <g className="dl-hero-bob">
                    <path d="M0 -30 C 22 -30, 24 -6, 5 10 L -5 10 C -24 -6, -22 -30, 0 -30 Z" fill="#ff5d6c" />
                    <path d="M0 -30 C 8 -30, 9 -6, 2 10 L -2 10 C -9 -6, -8 -30, 0 -30 Z" fill="#ffffff" opacity="0.55" />
                    <rect x="-5" y="16" width="10" height="8" rx="2" fill="#8a5a3c" />
                  </g>
                </g>
              </g>
            </g>
          </g>
          {!night && !rain && (
            <g className="dl-hero-cross" style={crossing(900, 38)} stroke="#33427a" strokeWidth="2.4" fill="none" strokeLinecap="round" opacity="0.72">
              {["M900 318 q 6 -7 12 0 q 6 -7 12 0", "M922 327 q 6 -7 12 0 q 6 -7 12 0", "M944 336 q 6 -7 12 0 q 6 -7 12 0"].map((d, i) => (
                <path key={d} d={d} className="dl-hero-flap" style={{ animationDelay: `${i * -0.2}s` }} />
              ))}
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
          <g transform="translate(0, 100)">
            <g className="dl-hero-breath" style={breath(7, 0)}>
          <path
            d="M-40 984 L-40 289 C 140 289, 140 276, 279 276 C 419 276, 419 295, 558 295 C 698 295, 698 258, 838 258 C 977 258, 977 263, 1117 263 C 1256 263, 1256 272, 1396 272 L1436 272 L1436 984 Z"
            fill={cfg.hills[0]}
            filter="url(#dlPaper)"
          />
            </g>
          </g>
        </g>

        {/* Hill 2: Soft green mid ridge + Windmill seated on the right ridge */}
        <g
          style={{
            transform: "translate(calc(var(--mx, 0) * -14.7px), calc(var(--my, 0) * -6.3px))",
            transition: "transform 0.6s cubic-bezier(0.22,1,0.36,1)",
          }}
        >
          <g transform="translate(0, 80)">
            <g className="dl-hero-breath" style={breath(8.7, -1.3)}>
          <path
            d="M-40 1048 L-40 371 C 116 371, 116 403, 233 403 C 349 403, 349 350, 465 350 C 582 350, 582 409, 698 409 C 814 409, 814 358, 931 358 C 1047 358, 1047 405, 1163 405 C 1280 405, 1280 412, 1396 412 L1436 412 L1436 1048 Z"
            fill={cfg.hills[1]}
            filter="url(#dlPaper)"
          />
          <g transform="translate(1333, 411)" filter="url(#dlLift)">
            <g data-hop>
            <path d="M-7 0 L-4 -58 L4 -58 L7 0 Z" fill="#ffffff" />
            <rect x="-3" y="-20" width="6" height="10" rx="2" fill="#2a97e0" />
            <g transform="translate(0, -58)">
              <g className="anim-mill" style={{ transformOrigin: "0px 0px", animationDuration: "9s" }}>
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
          <g transform="translate(0, 58)">
            <g className="dl-hero-breath" style={breath(10.4, -2.6)}>
          <path
            d="M-40 1106 L-40 469 C 140 469, 140 438, 279 438 C 419 438, 419 474, 558 474 C 698 474, 698 458, 838 458 C 977 458, 977 431, 1117 431 C 1256 431, 1256 467, 1396 467 L1436 467 L1436 1106 Z"
            fill={cfg.hills[2]}
            filter="url(#dlPaper)"
          />
          {TREES.map((t) => (
            <Tree key={t.x} t={t} />
          ))}
            </g>
          </g>
        </g>

        {/* Hill 4: Ocean blue ridge */}
        <g
          style={{
            transform: "translate(calc(var(--mx, 0) * -24.5px), calc(var(--my, 0) * -10.5px))",
            transition: "transform 0.6s cubic-bezier(0.22,1,0.36,1)",
          }}
        >
          <g transform="translate(0, 36)">
            <g className="dl-hero-breath" style={breath(12.1, -3.9)}>
          <path
            d="M-40 1163 L-40 541 C 116 541, 116 531, 233 531 C 349 531, 349 516, 465 516 C 582 516, 582 542, 698 542 C 814 542, 814 528, 931 528 C 1047 528, 1047 548, 1163 548 C 1280 548, 1280 520, 1396 520 L1436 520 L1436 1163 Z"
            fill={cfg.hills[3]}
            filter="url(#dlPaper)"
          />
          {NEAR_TREES.map((t) => (
            <Tree key={t.x} t={t} />
          ))}
            </g>
          </g>
        </g>

        {/* Hill 5: Foreground royal blue ridge */}
        <g transform="translate(0, 15)">
          <g className="dl-hero-breath" style={breath(13.8, -5.2)}>
        <path
          d="M-40 680 L-40 598 C 260 582, 480 612, 760 594 C 1040 576, 1240 604, 1436 588 L1436 680 Z"
          fill={cfg.hills[4]}
          filter="url(#dlPaper)"
        />
          </g>
        </g>

        {/* Rain overlay */}
        {state.weather === "rain" && (
          <g stroke="#e0f0ff" strokeWidth="2" strokeLinecap="round" opacity="0.62">
            {Array.from({ length: 64 }).map((_, i) => (
              <line
                key={i}
                x1={(i * 149) % 1396}
                y1={(i % 7) * 72}
                x2={((i * 149) % 1396) - 14}
                y2={36 + (i % 7) * 72}
                className="dl-hero-rain"
                style={{
                  animation: `dl-rain ${1 + (i % 4) * 0.16}s linear infinite`,
                  animationDelay: `${(i * 0.11) % 1}s`,
                }}
              />
            ))}
          </g>
        )}
        {/* Subtle paper grain */}
        <rect width="1396" height="640" filter="url(#dlGrain)" opacity="0.6" pointerEvents="none" />
      </svg>

      {/* Shade on the left, so white text stays readable on a pale sky */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0b1030]/35 via-[#0b1030]/10 to-transparent" />

      {/* On a narrow card the dial sits between the greeting and the buttons */}
      <div className="relative z-10 grid flex-1 grid-cols-[minmax(0,1fr)] content-between gap-x-6 gap-y-5 px-5 py-6 sm:py-7 sm:pl-9 sm:pr-7 @min-[720px]:grid-cols-[minmax(0,1fr)_276px] @min-[720px]:grid-rows-[auto_1fr]">
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-2 sm:justify-start sm:gap-4">
            <span className="whitespace-nowrap text-[15px] font-semibold text-white">
              <span className="sm:hidden">
                {formatWeekday(todayKey).slice(0, 3)} {formatDayMonth(todayKey)}
              </span>
              <span className="hidden sm:inline">
                {formatWeekday(todayKey)} {Number(todayKey.slice(8))} {formatMonth(todayKey)}
              </span>
            </span>

            <button
              type="button"
              onClick={cycleWeather}
              title="Tap to change the weather"
              className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3.5 text-[13px] font-semibold tabular-nums text-white backdrop-blur-md transition hover:bg-white/25 active:scale-95 sm:h-10"
            >
              <WeatherIcon className="h-4 w-4" />
              <HeroClock />
              <span className="whitespace-nowrap text-[12px] opacity-85">· {weatherText}</span>
            </button>
          </div>

          <Greeting words={words} />
          <CalmLine lines={calmLines} />
        </div>

        {/* Interactive 24-hour day dial */}
        <div
          data-no-burst
          className="relative aspect-square w-full max-w-[276px] cursor-default self-start justify-self-center @min-[720px]:col-start-2 @min-[720px]:row-span-2 @min-[720px]:row-start-1 @min-[720px]:mt-3"
          onMouseLeave={() => setHoveredBlockId(null)}
        >
          <div className="pointer-events-none absolute inset-[6%] rounded-full bg-[#0b1030]/30 backdrop-blur-xl" />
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

            {/* A tick at each quarter of the day */}
            {[0, 6, 12, 18].map((h) => {
              const p1 = arcPoint(dialCx, dialCy, 123.5, h);
              const p2 = arcPoint(dialCx, dialCy, 130.5, h);
              return (
                <line
                  key={h}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke="#ffffff"
                  strokeOpacity="0.9"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              );
            })}

            {/* Hour labels outside the ring, edged so they read over the sun or moon */}
            <g
              textAnchor="middle"
              fontSize="11"
              fontWeight="700"
              fill="#ffffff"
              stroke="#0b1030"
              strokeOpacity="0.55"
              strokeWidth="3"
              strokeLinejoin="round"
              paintOrder="stroke"
            >
              <text x="150" y="295.5">00</text>
              <text x="8.5" y="154">06</text>
              <text x="150" y="12.5">12</text>
              <text x="291.5" y="154">18</text>
            </g>

            {/* Interactive Block Arcs with wide transparent hit target + halo + hover expand */}
            {plan.map((b, i) => {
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
                    pathLength={1}
                    className="dl-hero-arc"
                    style={{
                      transition: "stroke-width 0.2s ease, stroke 0.2s ease",
                      animationDelay: `${0.25 + i * 0.05}s`,
                    }}
                  />
                </g>
              );
            })}

            {/* Breathing NOW indicator */}
            <g className="pointer-events-none">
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
          </svg>

          {/* Centre readout (opens the active or hovered block) */}
          <button
            type="button"
            onClick={() => {
              if (readout.block) openItem(readout.block.id);
              else scrollToSection("today-timeline");
            }}
            className="absolute inset-[21%] flex cursor-pointer flex-col items-center justify-center rounded-full bg-white px-3 text-center shadow-[0_10px_30px_-12px_rgba(10,16,48,0.5)]"
          >
            <span className="dl-hero-centre flex flex-col items-center">
              <span className="text-[12px] font-semibold" style={{ color: readout.color }}>
                {readout.eyebrow}
              </span>
              <span className="mt-0.5 line-clamp-2 text-[12.5px] font-semibold leading-tight text-[#0e1530]">
                {readout.title}
              </span>
              <span className="dl-font-display mt-1 whitespace-nowrap text-[30px] leading-none tabular-nums text-[#0e1530]">
                {readout.main}
              </span>
              <span className="mt-1 text-[12px] text-[#4a5272]">{readout.sub}</span>
              {readout.progress !== undefined && readout.block && (
                <span className="mt-1.5 h-1 w-14 overflow-hidden rounded-full bg-[#e6e9f3]">
                  <span
                    className="block h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.round(readout.progress * 100)}%`,
                      background: TONE_HEX[readout.block.tone],
                    }}
                  />
                </span>
              )}
            </span>
          </button>
        </div>

        <div className="min-w-0 self-end @min-[720px]:col-start-1">
          {/* 3 Clickable Glassmorphic Stat Tiles */}
          <div className="grid max-w-[492px] grid-cols-3 gap-3">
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
                className="rounded-2xl border border-white/28 bg-[#0b1030]/25 px-3.5 py-2.5 text-left backdrop-blur-md transition-all hover:bg-[#0b1030]/40 hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer"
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
              className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-4 sm:h-10 text-[13px] font-semibold text-[#0e1530] shadow-md transition-transform hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
            >
              <MoonStar className="h-4 w-4" />
              Close the day
            </button>

            <div className="inline-flex items-center gap-1 rounded-full border border-white/28 bg-[#0b1030]/30 p-1 backdrop-blur-md">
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
                    className={`flex h-11 w-11 items-center sm:h-8 sm:w-9 justify-center rounded-full transition-all cursor-pointer ${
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
      </div>
    </section>
  );
}
