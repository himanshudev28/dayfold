"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  Droplet,
  Dumbbell,
  Footprints,
  Moon,
  Pencil,
  Plus,
  ShoppingBasket,
  Sun,
  TimerReset,
  Undo2,
  Utensils,
  X,
} from "lucide-react";
import { WEEKDAY_SHORT, addDays, weekdayIndex } from "@/lib/dates";
import { recordFor, weekRecords } from "@/lib/day";
import { shownExercises } from "@/lib/exercises";
import { usePlanner } from "@/lib/store";
import type { ToneKey } from "@/lib/types";
import { triggerBurst } from "@/components/shared/ConfettiBurst";
import { CARD, CardHead, CountUp, PageHead, ViewRoot } from "@/components/shared/Drawers";
import { EmptyLine } from "@/components/shared/EmptyLine";

const MUSCLES: { name: string; tone: ToneKey }[] = [
  { name: "Shoulders", tone: "sun" },
  { name: "Chest", tone: "coral" },
  { name: "Arms", tone: "violet" },
  { name: "Core", tone: "green" },
  { name: "Upper back", tone: "sky" },
  { name: "Legs", tone: "blue" },
];

/** A card's subtitle in full: on a phone it wraps rather than being cut off. */
const wrapped = (text: string) => <span className="whitespace-normal">{text}</span>;

/** ["Mon", "Wed", "today"] -> "Mon, Wed & today" */
const joinDays = (d: string[]) =>
  d.length < 2 ? d.join("") : `${d.slice(0, -1).join(", ")} & ${d[d.length - 1]}`;

const STEPS_ROAD_D = "M24 140 C 110 150, 110 62, 210 70 S 330 158, 420 112 S 530 36, 584 46";
const BOTTLE_D =
  "M62 34 L106 34 L106 56 Q140 70 140 108 L140 270 Q140 290 120 290 L48 290 Q28 290 28 270 L28 108 Q28 70 62 56 Z";

const WEEK_MEALS = [
  { id: "mon", d: "Mon", name: "Lentil soup", ingredients: ["Red lentils", "Carrots", "Onions"] },
  { id: "tue", d: "Tue", name: "Chickpea curry", ingredients: ["Chickpeas", "Coconut milk", "Spinach", "Onions", "Rice"] },
  { id: "wed", d: "Wed", name: "Pasta primavera", ingredients: ["Pasta", "Courgette", "Parmesan", "Broccoli", "Peas"] },
  { id: "thu", d: "Thu", name: "Salmon + greens", ingredients: ["Salmon", "Broccoli", "Lemons", "Potatoes"] },
  { id: "fri", d: "Fri", name: "Veggie tacos", ingredients: ["Tortillas", "Black beans", "Avocados", "Tomatoes"] },
  { id: "sat", d: "Sat", name: "Shakshuka", ingredients: ["Tomatoes", "Onions", "Spinach"] },
  { id: "sun", d: "Sun", name: "Roast + veg", ingredients: ["Potatoes", "Carrots", "Courgette", "Peas"] },
];

const PLATE = [
  { k: "vegetables", label: "Vegetables", max: 3, start: 270, tone: "green", color: "#0e9f6e" },
  { k: "protein", label: "Protein", max: 2, start: 0, tone: "coral", color: "#e5486a" },
  { k: "grains", label: "Grains", max: 2, start: 90, tone: "sun", color: "#f5a700" },
  { k: "fruit", label: "Fruit", max: 2, start: 180, tone: "violet", color: "#7c5cff" },
] as const;
const PLATE_MAX = PLATE.reduce((s, p) => s + p.max, 0);

function polar(cx: number, cy: number, r: number, deg: number) {
  const rad = (deg * Math.PI) / 180;
  // Rounded so server and browser print the same digits
  return {
    x: Math.round((cx + r * Math.cos(rad)) * 100) / 100,
    y: Math.round((cy + r * Math.sin(rad)) * 100) / 100,
  };
}

function wedgePath(rOut: number, start: number) {
  const a = start + 3;
  const b = start + 87;
  const [p1, p2, p3, p4] = [
    polar(120, 120, 22, a),
    polar(120, 120, rOut, a),
    polar(120, 120, rOut, b),
    polar(120, 120, 22, b),
  ];
  return `M${p1.x} ${p1.y} L${p2.x} ${p2.y} A ${rOut} ${rOut} 0 0 1 ${p3.x} ${p3.y} L${p4.x} ${p4.y} A 22 22 0 0 0 ${p1.x} ${p1.y} Z`;
}

function starPath(cx: number, cy: number, r: number) {
  const i = r * 0.3;
  return `M${cx} ${cy - r} L${cx + i} ${cy - i} L${cx + r} ${cy} L${cx + i} ${cy + i} L${cx} ${cy + r} L${cx - i} ${cy + i} L${cx - r} ${cy} L${cx - i} ${cy - i} Z`;
}

/* Sleep dial: 20:00 on the left, 10:00 on the right, over the top half circle */
const DIAL = { cx: 170, cy: 176, r: 136, from: 20 * 60, to: 34 * 60 };
const dialMin = (min: number) => (min < 14 * 60 ? min + 1440 : min);
const dialAngle = (min: number) => {
  const m = Math.max(DIAL.from, Math.min(DIAL.to, dialMin(min)));
  return 180 + ((m - DIAL.from) / (DIAL.to - DIAL.from)) * 180;
};

function formatHHMM(min: number) {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

const RING_C = 2 * Math.PI * 20;
const REST_C = 2 * Math.PI * 19;
const REST_SECONDS = 60;

export function HealthView() {
  const {
    state,
    addWater,
    addSteps,
    toggleExerciseSet,
    setSleepTimes,
    incrementPlate,
    toggleGrocery,
    showToast,
    todayKey,
    setPlannedMeals,
    setEditing,
    demo,
  } = usePlanner();

  const [muscle, setMuscle] = useState<string | null>(null);
  // Where the pointer is over the figure, for the name that follows it
  const [muscleAt, setMuscleAt] = useState<{ x: number; y: number } | null>(null);
  const [stepDay, setStepDay] = useState<string | null>(null);
  const [night, setNight] = useState<number | null>(null);
  const [plateKey, setPlateKey] = useState<string | null>(null);
  const meals = state.plannedMeals;
  const [knob, setKnob] = useState<"bed" | "wake" | null>(null);
  const [restLeft, setRestLeft] = useState(0);
  const [slosh, setSlosh] = useState(0);
  const [waterReminderDismissed, setWaterReminderDismissed] = useState(false);
  // Times moved on an account with no night yet, held until both are the person's own
  const [draft, setDraft] = useState<{ bed?: number; wake?: number }>({});
  // Unticking the only set ever ticked must not take the routine off the screen
  const [keepRoutine, setKeepRoutine] = useState(false);
  const sleepRef = useRef<SVGSVGElement>(null);
  const knobHeld = useRef(false);

  // A swipe over the dial scrolls the page; only a finger on the moon or sun holds it still.
  // React's touch listeners are passive, so this one is added by hand.
  useEffect(() => {
    const dial = sleepRef.current;
    if (!dial) return;
    const stopScroll = (e: TouchEvent) => {
      if (knobHeld.current && e.cancelable) e.preventDefault();
    };
    dial.addEventListener("touchmove", stopScroll, { passive: false });
    return () => dial.removeEventListener("touchmove", stopScroll);
  }, []);
  const roadRef = useRef<SVGPathElement>(null);
  const [road, setRoad] = useState({
    house: { x: 157.6, y: 68.2 },
    trees: { x: 303, y: 94.5 },
    lighthouse: { x: 444.9, y: 90.8 },
    flag: { x: 584, y: 46 },
    walker: { x: 321.7, y: 106.8 },
  });

  useEffect(() => {
    if (restLeft <= 0) return;
    const t = setTimeout(() => {
      setRestLeft(restLeft - 1);
      if (restLeft === 1) {
        showToast({ title: "Rest complete", subtitle: "Ready for your next set!", tone: "sun", icon: "sparkle" });
      }
    }, 1000);
    return () => clearTimeout(t);
  }, [restLeft, showToast]);

  useEffect(() => {
    if (!slosh) return;
    const t = setTimeout(() => setSlosh(0), 260);
    return () => clearTimeout(t);
  }, [slosh]);

  const exercises = shownExercises(state, demo || keepRoutine);
  const totalSets = exercises.reduce((s, e) => s + e.sets.length, 0);
  const doneSets = exercises.reduce((s, e) => s + e.sets.filter(Boolean).length, 0);
  // The figure is only as good as the muscles the exercises name
  const showMuscles = exercises.some((e) => e.muscles.length > 0);
  const addExercise = () => setEditing({ kind: "exercise" });
  // The dial starts from the last times set; they count only once set today
  const sleptToday = state.sleepSetOn === todayKey;
  // Only this device may know the latest times, so the records are asked too
  const lastNight = sleptToday
    ? undefined
    : Object.values(state.days)
        .filter((d) => d.date < todayKey && d.sleepBedMin !== null && d.sleepWakeMin !== null)
        .sort((a, b) => b.date.localeCompare(a.date))[0];
  // Until someone has set a night, the times the planner starts with are not shown as theirs
  const nightSet = demo || sleptToday || lastNight !== undefined;
  const drafted = !nightSet && (draft.bed !== undefined || draft.wake !== undefined);
  const bedMin = demo ? state.sleepBedMin : lastNight?.sleepBedMin ?? (nightSet ? undefined : draft.bed) ?? state.sleepBedMin;
  const wakeMin = demo ? state.sleepWakeMin : lastNight?.sleepWakeMin ?? (nightSet ? undefined : draft.wake) ?? state.sleepWakeMin;
  const planMin = (1440 - bedMin + wakeMin) % 1440;
  const sleepMin = sleptToday ? planMin : 0;
  const stepFrac = Math.min(1, state.steps / state.stepsGoal);

  // The goal line sits four fifths of the way up
  const barPct = (steps: number) => Math.min(100, Math.max(3, (steps / state.stepsGoal) * 80));

  const todayIdx = weekdayIndex(todayKey);
  const records = weekRecords(state);
  const stepWeek = WEEKDAY_SHORT.map((day, i) => ({
    day,
    today: i === todayIdx,
    known: i === todayIdx || Boolean(records[i]),
    steps: i === todayIdx ? state.steps : records[i]?.steps ?? 0,
  }));

  // Seven nights ending today; a night without a record has no star
  const sleepWeek = Array.from({ length: 7 }, (_, i) => {
    const key = addDays(todayKey, i - 6);
    const rec = i === 6 ? null : recordFor(state, key);
    const bed = i === 6 ? (sleptToday ? state.sleepBedMin : null) : rec?.sleepBedMin ?? null;
    const wake = i === 6 ? (sleptToday ? state.sleepWakeMin : null) : rec?.sleepWakeMin ?? null;
    const h =
      bed === null || wake === null ? null : Math.round((((1440 - bed + wake) % 1440) / 60) * 10) / 10;
    return { key, day: WEEKDAY_SHORT[weekdayIndex(key)], h, x: 24 + (i * 292) / 6 };
  });
  const sleepPoints = sleepWeek.flatMap((n) =>
    n.h === null
      ? []
      : [{ ...n, h: n.h, y: Math.min(108, Math.max(12, 54 - (n.h - 7) * 16)) }]
  );
  const sleepAvg = sleepPoints.reduce((sum, p) => sum + p.h, 0) / Math.max(1, sleepPoints.length);
  const goodNights = sleepPoints.filter((p) => p.h >= 7).length;

  const trainedWhen = (name: string) => {
    const ids = exercises.filter((e) => e.muscles.includes(name)).map((e) => e.id);
    const trained = WEEKDAY_SHORT.flatMap((day, i) => {
      if (i === todayIdx) {
        return exercises.some((e) => ids.includes(e.id) && e.sets.some(Boolean)) ? ["today"] : [];
      }
      return ids.some((id) => records[i]?.exerciseSets[id]?.some(Boolean)) ? [day] : [];
    });
    return trained.length ? `${name} · trained ${joinDays(trained)}` : `${name} · not trained yet this week`;
  };

  const rings: { name: string; label: string; frac: number; tone: ToneKey; color: string; icon: typeof Droplet }[] = [
    { name: "Water", label: `${state.waterGlasses}/${state.waterGoal}`, frac: Math.min(1, state.waterGlasses / state.waterGoal), tone: "sky", color: "#1d8fe1", icon: Droplet },
    { name: "Steps", label: `${(state.steps / 1000).toFixed(1)}k`, frac: stepFrac, tone: "green", color: "#0e9f6e", icon: Footprints },
    ...(demo
      ? [{ name: "Gym", label: `${doneSets}/${totalSets}`, frac: doneSets / Math.max(1, totalSets), tone: "coral" as const, color: "#e5486a", icon: Dumbbell }]
      : []),
    { name: "Sleep", label: sleptToday ? `${(sleepMin / 60).toFixed(1)}h` : "—", frac: Math.min(1, sleepMin / 480), tone: "violet", color: "#7c5cff", icon: Moon },
  ];
  const ringsPct = Math.round((rings.reduce((s, r) => s + r.frac, 0) / rings.length) * 100);

  const plateTotal = PLATE.reduce((s, p) => s + state.plate[p.k], 0);

  const groceries = useMemo(() => {
    const needed = new Set(WEEK_MEALS.filter((m) => meals.includes(m.id)).flatMap((m) => m.ingredients));
    // An ingredient has no saved item until it is first ticked
    return [...needed]
      .sort((a, b) => a.localeCompare(b))
      .map((text) => ({ text, done: state.groceries.some((g) => g.text === text && g.done) }));
  }, [meals, state.groceries]);

  useEffect(() => {
    const p = roadRef.current;
    if (!p) return;
    const len = p.getTotalLength();
    const at = (r: number) => {
      const pt = p.getPointAtLength(r * len);
      return { x: pt.x, y: pt.y };
    };
    // Landmarks stand a little back from the road; the walker is on it
    const beside = (r: number) => ({ x: at(r).x, y: at(r).y - 8 });
    setRoad({
      house: beside(0.25),
      trees: beside(0.5),
      lighthouse: beside(0.75),
      flag: beside(1),
      walker: at(stepFrac),
    });
  }, [stepFrac]);

  /* Sleep dial */
  const bedPt = polar(DIAL.cx, DIAL.cy, DIAL.r, dialAngle(bedMin));
  const wakePt = polar(DIAL.cx, DIAL.cy, DIAL.r, dialAngle(wakeMin));

  const setKnobTo = (which: "bed" | "wake", rawMin: number) => {
    const m = Math.max(DIAL.from, Math.min(DIAL.to, Math.round(rawMin / 15) * 15));
    // The moon always stays at least an hour before the sun
    const time = (which === "bed" ? Math.min(m, dialMin(wakeMin) - 60) : Math.max(m, dialMin(bedMin) + 60)) % 1440;
    const next = { ...draft, [which]: time };
    // A first night counts once both times were moved, never one of them with a built-in one
    if (!nightSet && (next.bed === undefined || next.wake === undefined)) setDraft(next);
    else setSleepTimes(which === "bed" ? time : bedMin, which === "wake" ? time : wakeMin);
  };

  const onDialMove = (e: React.PointerEvent) => {
    if (!knob || !sleepRef.current) return;
    const rect = sleepRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 340;
    const y = ((e.clientY - rect.top) / rect.height) * 196;
    let deg = (Math.atan2(y - DIAL.cy, x - DIAL.cx) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    if (deg < 90) deg = 360;
    if (deg < 180) deg = 180;
    setKnobTo(knob, DIAL.from + ((deg - 180) / 180) * (DIAL.to - DIAL.from));
  };

  const knobProps = (which: "bed" | "wake", label: string, value: number) => ({
    role: "slider",
    tabIndex: 0,
    "aria-label": label,
    "aria-valuemin": DIAL.from,
    "aria-valuemax": DIAL.to,
    "aria-valuenow": dialMin(value),
    "aria-valuetext": nightSet || drafted ? formatHHMM(value) : "Not set",
    className: "dl-knob",
    style: { cursor: knob === which ? "grabbing" : "grab" } as React.CSSProperties,
    onPointerDown: (e: React.PointerEvent<SVGGElement>) => {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      knobHeld.current = true;
      setKnob(which);
    },
    onPointerUp: () => {
      knobHeld.current = false;
      setKnob(null);
    },
    onPointerCancel: () => {
      knobHeld.current = false;
      setKnob(null);
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      const step = { ArrowLeft: -15, ArrowDown: -15, ArrowRight: 15, ArrowUp: 15 }[e.key];
      if (!step) return;
      e.preventDefault();
      setKnobTo(which, dialMin(value) + step);
    },
  });

  const muscleGroup = (name: string) => ({
    opacity: !muscle || muscle === name ? 1 : 0.25,
    onMouseEnter: () => setMuscle(name),
    style: {
      cursor: "pointer",
      transformBox: "fill-box",
      transformOrigin: "center",
      transform: muscle === name ? "scale(1.06)" : "none",
      transition: "opacity 0.25s, transform 0.3s cubic-bezier(0.34,1.56,0.64,1)",
    } as React.CSSProperties,
  });

  const drinkGlass = (e: React.MouseEvent) => {
    addWater(1);
    setWaterReminderDismissed(true);
    setSlosh((s) => (s > 0 ? -4 : 4));
    triggerBurst(e, "Glug!", 740);
  };

  const fillPlate = (e: React.MouseEvent | React.KeyboardEvent, p: (typeof PLATE)[number]) => {
    const full = state.plate[p.k] >= p.max;
    incrementPlate(p.k);
    if (!full) triggerBurst(e.currentTarget as HTMLElement, p.label, 720);
  };

  return (
    <ViewRoot>
      <PageHead
        eyebrow="Health"
        title="Look after you, today"
        intro="Water, a workout, a walk, a good night and a full plate. Every ring fills as you go."
      >
        <div className="flex items-center gap-3">
          {rings.map((r) => {
            const Icon = r.icon;
            return (
              <div key={r.name} className="flex flex-col items-center gap-1" title={`${r.name}: ${r.label}`}>
                <div className="relative">
                  <svg width="50" height="50" className="-rotate-90" aria-hidden="true">
                    <circle cx="25" cy="25" r="20" fill="var(--dl-surface)" stroke={`var(--dl-soft-${r.tone})`} strokeWidth="5" />
                    <motion.circle
                      cx="25"
                      cy="25"
                      r="20"
                      fill="none"
                      stroke={r.color}
                      strokeWidth="5"
                      strokeLinecap="round"
                      strokeDasharray={RING_C}
                      initial={{ strokeDashoffset: RING_C }}
                      animate={{ strokeDashoffset: RING_C * (1 - r.frac) }}
                      transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                    />
                  </svg>
                  <Icon className="absolute inset-0 m-auto h-4 w-4" style={{ color: r.color }} />
                </div>
                <span className="text-[11px] font-semibold text-[var(--dl-ink-2)] tabular-nums">{r.label}</span>
              </div>
            );
          })}
          <div
            className="ml-1 hidden rounded-2xl border bg-white px-3 py-2 text-center sm:block"
            style={{ borderColor: "var(--dl-line)" }}
          >
            <p className="dl-display text-[30px] leading-none">
              <CountUp value={ringsPct} />%
            </p>
            <p className="text-[11px] font-semibold text-[var(--dl-ink-3)]">of today&apos;s rings</p>
          </div>
        </div>
      </PageHead>

      {/* Water + Gym */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
        <div className={CARD}>
          <CardHead
            icon={Droplet}
            tone="sky"
            title="Water"
            sub={wrapped(`${state.waterGlasses} of ${state.waterGoal} glasses`)}
            right={
              <button
                type="button"
                className="dl-btn dl-btn-ghost dl-btn-sm"
                aria-label="Undo last glass"
                disabled={state.waterGlasses === 0}
                onClick={() => {
                  if (state.waterGlasses <= 1) setWaterReminderDismissed(false);
                  addWater(-1);
                }}
              >
                <Undo2 className="h-3.5 w-3.5" />
                Undo
              </button>
            }
          />
          <div className="relative mx-auto mt-3 flex flex-1 items-center">
            <AnimatePresence>
              {state.waterGlasses < state.waterGoal && !waterReminderDismissed && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.86 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="dl-float pointer-events-none absolute top-[4%] -right-6 z-10 rounded-2xl rounded-bl-sm px-3 py-1.5 text-[12px] font-semibold shadow-lg"
                  style={{ background: "var(--dl-sky)", color: "var(--dl-on-tone)" }}
                >
                  Time for a glass
                </motion.div>
              )}
            </AnimatePresence>
            <motion.button
              type="button"
              whileHover={{ scale: 1.02, rotate: -1 }}
              whileTap={{ scale: 0.97 }}
              onClick={drinkGlass}
              title="Tap to drink a glass"
              aria-label={`Drink a glass of water. ${state.waterGlasses} of ${state.waterGoal} so far.`}
              className="block cursor-pointer"
            >
              <svg width="176" height="314" viewBox="0 0 168 300" aria-hidden="true">
                <defs>
                  <clipPath id="hl-bottle">
                    <path d={BOTTLE_D} />
                  </clipPath>
                  <linearGradient id="hl-water" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#7cd3ff" />
                    <stop offset="100%" stopColor="#1d8fe1" />
                  </linearGradient>
                </defs>
                <g clipPath="url(#hl-bottle)">
                  <rect width="168" height="300" fill="var(--dl-glass)" />
                  <g
                    style={{
                      transform: `rotate(${slosh}deg)`,
                      transformOrigin: "84px 200px",
                      transition: "transform 0.4s ease-out",
                    }}
                  >
                    <g
                      style={{
                        transform: `translateY(${288 - Math.min(state.waterGlasses, state.waterGoal) * (216 / state.waterGoal)}px)`,
                        transition: "transform 0.9s cubic-bezier(0.22,1,0.36,1)",
                      }}
                    >
                      <path
                        className="dl-wave"
                        d="M-200 0 q 22.5 -9 45 0 t 45 0 t 45 0 t 45 0 t 45 0 t 45 0 t 45 0 t 45 0 t 45 0 L 250 320 L -200 320 Z"
                        fill="url(#hl-water)"
                        opacity="0.55"
                      />
                      <path
                        className="dl-wave"
                        d="M-180 6 q 22.5 9 45 0 t 45 0 t 45 0 t 45 0 t 45 0 t 45 0 t 45 0 t 45 0 t 45 0 L 250 320 L -180 320 Z"
                        fill="url(#hl-water)"
                        style={{ animationDuration: "2.3s" }}
                      />
                    </g>
                  </g>
                  {state.waterGlasses > 0 &&
                    [50, 67, 84, 101, 118].map((cx, i) => (
                      <circle
                        key={cx}
                        className="dl-bubble"
                        cx={cx}
                        cy="284"
                        r={i % 2 ? 3 : 2}
                        fill="#fff"
                        opacity="0.7"
                        style={{ animationDelay: `${i * 0.5}s` }}
                      />
                    ))}
                  {[261, 234, 207, 180, 153, 126, 99].map((y) => (
                    <path key={y} d={`M120 ${y} L134 ${y}`} stroke="#ffffff" strokeWidth="2" strokeLinecap="round" opacity="0.8" />
                  ))}
                </g>
                <path d={BOTTLE_D} fill="none" stroke="#c9d3e6" strokeWidth="3" />
                <rect x="56" y="12" width="56" height="26" rx="8" fill="#3451e8" />
                <rect x="56" y="12" width="56" height="8" rx="4" fill="#4f6bff" />
                <path d="M44 110 L44 250" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity="0.75" />
                <text
                  x="84"
                  y="200"
                  textAnchor="middle"
                  fontSize="34"
                  fill="var(--dl-ink)"
                  style={{ fontFamily: "var(--font-dl-display)" }}
                >
                  {state.waterGlasses * 250} ml
                </text>
              </svg>
            </motion.button>
          </div>
          <div
            className="mt-3 flex items-center justify-center gap-1.5"
            role="img"
            aria-label={`${state.waterGlasses} of ${state.waterGoal} glasses`}
          >
            {Array.from({ length: state.waterGoal }).map((_, i) => {
              const on = i < state.waterGlasses;
              return (
                <svg
                  key={i}
                  width="18"
                  height="22"
                  viewBox="0 0 18 22"
                  aria-hidden="true"
                  style={{
                    transform: on ? "none" : "translateY(2px)",
                    transition: "transform 0.4s cubic-bezier(0.34,1.56,0.64,1)",
                  }}
                >
                  <path
                    d="M9 1 C 9 1 2 9 2 14 a 7 7 0 0 0 14 0 C 16 9 9 1 9 1 Z"
                    fill={on ? "#1d8fe1" : "var(--dl-track)"}
                    style={{ transition: "fill 0.3s" }}
                  />
                </svg>
              );
            })}
          </div>
          <p className="mt-2 text-center text-[12px] text-[var(--dl-ink-3)]">
            {!state.waterGlasses
              ? "No water yet today · tap the bottle for your first glass"
              : state.waterLastTime
                ? `Last glass ${state.waterLastTime} · tap the bottle for another`
                : "Tap the bottle for another"}
          </p>
        </div>

        <div className={CARD}>
          <CardHead
            icon={Dumbbell}
            tone="coral"
            title="Gym"
            sub={wrapped(
              exercises.length
                ? `${demo ? "Upper body + core · " : ""}${doneSets} of ${totalSets} sets`
                : "Your exercises, ticked off set by set",
            )}
            right={
              <AnimatePresence mode="wait" initial={false}>
                {restLeft > 0 ? (
                  <motion.div
                    key="rest"
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    transition={{ duration: 0.18 }}
                    className="flex items-center gap-2 rounded-full py-1 pr-1 pl-3"
                    style={{ background: "var(--dl-amber-soft)" }}
                  >
                    <span className="text-[12px] font-semibold" style={{ color: "var(--dl-amber)" }}>
                      Rest
                    </span>
                    <span className="relative" role="timer" aria-label={`${restLeft} seconds of rest left`}>
                      <svg width="46" height="46" className="block -rotate-90" aria-hidden="true">
                        <circle cx="23" cy="23" r="19" fill="var(--dl-surface)" stroke="var(--dl-soft-sun)" strokeWidth="4" />
                        <circle
                          cx="23"
                          cy="23"
                          r="19"
                          fill="none"
                          stroke="#f5a700"
                          strokeWidth="4"
                          strokeLinecap="round"
                          strokeDasharray={REST_C}
                          strokeDashoffset={REST_C * (1 - restLeft / REST_SECONDS)}
                          style={{ transition: "stroke-dashoffset 1s linear" }}
                        />
                      </svg>
                      <span className="absolute inset-0 flex items-center justify-center text-[12.5px] font-bold tabular-nums">
                        {restLeft}
                      </span>
                    </span>
                    <button
                      type="button"
                      aria-label="Skip rest"
                      onClick={() => setRestLeft(0)}
                      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--dl-ink-2)] transition-colors hover:bg-[var(--dl-surface)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </motion.div>
                ) : exercises.length > 0 && (
                  <motion.span
                    key="hint"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.18 }}
                    className="dl-chip dl-chip-grey max-sm:hidden"
                  >
                    <TimerReset className="h-3 w-3" />
                    60 s rest after each set
                  </motion.span>
                )}
              </AnimatePresence>
            }
          />
          {exercises.length > 0 && (
            <div className="mb-4 h-2 overflow-hidden rounded-full bg-[var(--dl-surface-2)]">
              <div
                className="h-full rounded-full transition-[width] duration-700"
                style={{
                  width: `${(doneSets / Math.max(1, totalSets)) * 100}%`,
                  background: "linear-gradient(90deg, #ff8fa6, #e5486a)",
                }}
              />
            </div>
          )}
          <div className={`grid grid-cols-[minmax(0,1fr)] gap-5 ${showMuscles ? "md:grid-cols-[minmax(0,1fr)_180px]" : ""} ${
            // Beside the tall water card, an empty one keeps its line in the middle
            exercises.length ? "" : "my-auto"
          }`}>
            <div>
              <div className="divide-y divide-[var(--dl-line)]">
                {exercises.map((ex, idx) => {
                  const allDone = ex.sets.every(Boolean);
                  // The fifth exercise trains legs, which are blue everywhere else on this card
                  const tone: ToneKey = ex.muscles[0] === "Legs" ? "blue" : ex.tone;
                  return (
                    <div key={ex.id} className="flex min-h-[64px] items-center gap-3 py-2.5">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] text-[13px] font-bold"
                        style={{ background: `var(--dl-soft-${tone})`, color: `var(--dl-tone-${tone})` }}
                      >
                        {allDone ? <Check className="h-4 w-4" strokeWidth={3} /> : idx + 1}
                      </span>
                      <button
                        type="button"
                        aria-label={`Edit ${ex.name}`}
                        aria-describedby={`ex-detail-${ex.id}`}
                        title="Edit or delete"
                        onClick={() => setEditing({ kind: "exercise", id: ex.id })}
                        className="group min-h-[44px] min-w-0 flex-1 cursor-pointer rounded-xl text-left break-words"
                      >
                        <span
                          className={`block text-[14px] font-semibold ${
                            allDone ? "text-[var(--dl-ink-3)] line-through" : ""
                          }`}
                        >
                          {ex.name}
                          <Pencil
                            aria-hidden="true"
                            className="ml-1.5 inline h-3 w-3 text-[var(--dl-ink-3)] opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 pointer-coarse:opacity-70"
                          />
                        </span>
                        <span id={`ex-detail-${ex.id}`} className="block text-[12px] text-[var(--dl-ink-3)]">
                          {ex.detail}
                        </span>
                      </button>
                      <div className="flex max-w-[104px] shrink-0 flex-wrap justify-end gap-1.5 sm:max-w-none">
                        {ex.sets.map((done, s) => (
                          <motion.button
                            key={s}
                            type="button"
                            aria-pressed={done}
                            aria-label={`${ex.name} set ${s + 1}${done ? " done" : ""}`}
                            whileHover={{ scale: 1.12 }}
                            whileTap={{ scale: 0.85 }}
                            onClick={(e) => {
                              toggleExerciseSet(ex.id, s);
                              if (done) {
                                // Only when nothing is hidden right now
                                if (exercises === state.exercises) setKeepRoutine(true);
                                return;
                              }
                              // One set is a few sparks; the last one of an exercise names it
                              if (ex.sets.every((on, i) => on || i === s)) triggerBurst(e, `${ex.name} done!`, 760);
                              else triggerBurst(e, "", 760, 8);
                              setRestLeft(REST_SECONDS);
                            }}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-2 text-[11px] font-bold transition-colors"
                            style={
                              done
                                ? { borderColor: `var(--dl-tone-${tone})`, background: `var(--dl-tone-${tone})`, color: "var(--dl-on-tone)" }
                                : { borderColor: "var(--dl-line-2)", background: "var(--dl-surface)", color: "var(--dl-ink-3)" }
                            }
                          >
                            {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : s + 1}
                          </motion.button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
              {exercises.length ? (
                <button type="button" onClick={addExercise} className="dl-btn dl-btn-ghost dl-btn-sm mt-3 pointer-coarse:min-h-[44px]">
                  <Plus className="h-3.5 w-3.5" />
                  Add exercise
                </button>
              ) : (
                <EmptyLine action={{ label: "Add exercise", onClick: addExercise }}>No routine yet</EmptyLine>
              )}
            </div>

            {showMuscles && (
              <div
                className="rounded-3xl bg-[var(--dl-surface-2)] p-3"
                onMouseLeave={() => {
                  setMuscle(null);
                  setMuscleAt(null);
                }}
              >
                <p className="dl-eyebrow mb-1 text-center">This week</p>
                <div
                  className="relative mx-auto w-[180px]"
                  onPointerMove={(e) => {
                    const box = e.currentTarget.getBoundingClientRect();
                    setMuscleAt({ x: e.clientX - box.left, y: e.clientY - box.top });
                  }}
                  onPointerLeave={() => {
                    setMuscle(null);
                    setMuscleAt(null);
                  }}
                >
                  <svg viewBox="0 0 180 330" className="block w-full" role="img" aria-label="Muscles trained this week">
                    <g className="hl-body" fill="var(--dl-surface-2)" stroke="var(--dl-line-2)" strokeWidth="1.5">
                      <circle cx="90" cy="38" r="22" />
                      <rect x="80" y="58" width="20" height="14" rx="4" />
                      <path d="M50 80 Q90 66 130 80 L128 190 Q90 200 52 190 Z" />
                    </g>
                    <g fill="var(--dl-tone-sky)" {...muscleGroup("Upper back")}>
                      <path d="M70 72 Q90 62 110 72 L104 82 Q90 78 76 82 Z" />
                    </g>
                    <g fill="var(--dl-tone-sun)" {...muscleGroup("Shoulders")}>
                      <circle cx="52" cy="90" r="14" />
                      <circle cx="128" cy="90" r="14" />
                    </g>
                    <g fill="var(--dl-tone-coral)" {...muscleGroup("Chest")}>
                      <rect x="62" y="86" width="26" height="32" rx="10" />
                      <rect x="92" y="86" width="26" height="32" rx="10" />
                    </g>
                    <g fill="var(--dl-tone-violet)" {...muscleGroup("Arms")}>
                      <rect x="34" y="104" width="15" height="58" rx="7.5" />
                      <rect x="131" y="104" width="15" height="58" rx="7.5" />
                      <rect x="29" y="166" width="13" height="52" rx="6.5" />
                      <rect x="138" y="166" width="13" height="52" rx="6.5" />
                    </g>
                    <g fill="var(--dl-tone-green)" {...muscleGroup("Core")}>
                      <rect x="68" y="122" width="44" height="64" rx="12" />
                    </g>
                    <g fill="var(--dl-tone-blue)" {...muscleGroup("Legs")}>
                      <rect x="64" y="196" width="24" height="72" rx="12" />
                      <rect x="92" y="196" width="24" height="72" rx="12" />
                      <rect x="67" y="274" width="18" height="48" rx="9" />
                      <rect x="95" y="274" width="18" height="48" rx="9" />
                    </g>
                    <path
                      d="M90 126 L90 182 M72 144 L108 144 M72 162 L108 162"
                      stroke="#ffffff"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      opacity="0.7"
                      pointerEvents="none"
                    />
                  </svg>
                  {muscle && muscleAt && (
                    // The caption below says the same to a screen reader
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute z-10 w-max max-w-[190px] -translate-x-1/2 -translate-y-full rounded-full px-3 py-1 text-center text-[11px] font-semibold text-white shadow-lg"
                      style={{
                        left: Math.min(110, Math.max(70, muscleAt.x)),
                        top: muscleAt.y - 10,
                        background: "var(--dl-solid)",
                      }}
                    >
                      {trainedWhen(muscle)}
                    </span>
                  )}
                </div>
                <div className="mt-2 flex flex-wrap justify-center gap-1">
                  {MUSCLES.map((m) => (
                    <span
                      key={m.name}
                      className="dl-chip cursor-default"
                      onMouseEnter={() => setMuscle(m.name)}
                      style={{ background: `var(--dl-soft-${m.tone})`, color: `var(--dl-tone-${m.tone})` }}
                    >
                      {m.name}
                    </span>
                  ))}
                </div>
                <p className="mt-2 text-center text-[11.5px] text-[var(--dl-ink-3)]">
                  {muscle ? trainedWhen(muscle) : "Hover a muscle to see when"}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Steps + Sleep */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className={CARD}>
          <CardHead
            icon={Footprints}
            tone="green"
            title="Steps"
            sub={wrapped(
              state.steps >= state.stepsGoal
                ? "Goal reached. The flag is yours."
                : `${
                    // The lighthouse stands three quarters of the way
                    stepFrac < 0.75 ? `${(state.stepsGoal * 0.75 - state.steps).toLocaleString("en-US")} more to the lighthouse · ` : ""
                  }${(state.stepsGoal - state.steps).toLocaleString("en-US")} to your ${state.stepsGoal.toLocaleString("en-US")} goal`,
            )}
            right={
              <button
                type="button"
                className="dl-btn dl-btn-ghost dl-btn-sm"
                onClick={(e) => {
                  addSteps(1000);
                  triggerBurst(e, "+1,000 steps", 700);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Log a walk</span>
                <span className="sm:hidden">Walk</span>
              </button>
            }
          />
          <div className="flex items-end gap-2">
            <p className="dl-display text-[44px] leading-none tabular-nums">
              <CountUp value={state.steps} />
            </p>
            <p className="mb-1.5 text-[13px] text-[var(--dl-ink-3)]">
              / {state.stepsGoal.toLocaleString("en-US")} steps
            </p>
          </div>
          <div
            className="relative mt-2 overflow-hidden rounded-3xl"
            style={{ background: "linear-gradient(180deg, var(--dl-dawn), var(--dl-soft-green))" }}
          >
            <svg viewBox="0 0 608 180" className="block w-full" aria-hidden="true">
              <path d="M0 150 C 150 120, 300 170, 608 130 L608 180 L0 180 Z" fill="var(--dl-hill)" />
              <path ref={roadRef} d={STEPS_ROAD_D} fill="none" stroke="var(--dl-surface)" strokeWidth="14" strokeLinecap="round" />
              <path d={STEPS_ROAD_D} fill="none" stroke="var(--dl-line-2)" strokeWidth="2" strokeDasharray="6 8" strokeLinecap="round" />
              <path
                d={STEPS_ROAD_D}
                fill="none"
                stroke="#0e9f6e"
                strokeWidth="5"
                strokeLinecap="round"
                pathLength={1}
                strokeDasharray={`${stepFrac} 1`}
                style={{ transition: "stroke-dasharray 1.2s cubic-bezier(0.22,1,0.36,1)" }}
              />
              <g transform={`translate(${road.house.x} ${road.house.y})`} opacity={stepFrac >= 0.25 ? 1 : 0.45} style={{ transition: "opacity 0.6s" }}>
                <g transform="translate(-14 -40)">
                  <rect x="0" y="12" width="28" height="22" rx="2" fill="var(--dl-surface)" stroke="#d9deec" />
                  <path d="M-3 12 L14 0 L31 12 Z" fill="#ff8a65" />
                  <rect x="10" y="22" width="8" height="12" fill="#5869c9" />
                  <path d="M0 16 L28 16" stroke="#ffc53d" strokeWidth="3" />
                </g>
              </g>
              <g transform={`translate(${road.trees.x} ${road.trees.y})`} opacity={stepFrac >= 0.5 ? 1 : 0.45} style={{ transition: "opacity 0.6s" }}>
                <g transform="translate(-16 -44)">
                  <circle cx="10" cy="16" r="12" fill="#5d9a64" />
                  <circle cx="24" cy="20" r="10" fill="#4e8a5a" />
                  <rect x="9" y="26" width="3" height="16" fill="#3b4466" />
                  <rect x="23" y="28" width="3" height="14" fill="#3b4466" />
                </g>
              </g>
              <g transform={`translate(${road.lighthouse.x} ${road.lighthouse.y})`} opacity={stepFrac >= 0.75 ? 1 : 0.45} style={{ transition: "opacity 0.6s" }}>
                <g transform="translate(-9 -58)">
                  <path d="M3 56 L6 12 L12 12 L15 56 Z" fill="var(--dl-surface)" stroke="#d9deec" />
                  <path d="M4 26 L14 26 M4 40 L14 40" stroke="#e5486a" strokeWidth="5" />
                  <rect x="4" y="4" width="10" height="9" fill="#ffd977" />
                  <path d="M3 4 L9 -4 L15 4 Z" fill="#3451e8" />
                </g>
              </g>
              <g transform={`translate(${road.flag.x} ${road.flag.y - 8})`} opacity={stepFrac >= 1 ? 1 : 0.45} style={{ transition: "opacity 0.6s" }}>
                <g transform="translate(-2 -40)">
                  <path d="M0 0 L0 40" stroke="#3b4466" strokeWidth="2" />
                  <path d="M0 0 L20 6 L0 12 Z" fill="#ffc53d" />
                </g>
              </g>
              <g
                style={{
                  transform: `translate(${road.walker.x}px, ${road.walker.y}px)`,
                  transition: "transform 1.2s cubic-bezier(0.22,1,0.36,1)",
                }}
              >
                <g className="dl-bob">
                  <circle cx="0" cy="-30" r="6" fill="#f3c7a6" />
                  <path d="M-6 -33 C -5 -40, 6 -40, 6 -33 Z" fill="#3451e8" />
                  <rect x="-5" y="-24" width="10" height="14" rx="4" fill="#0e9f6e" />
                  <path
                    className="dl-pedal"
                    d="M-2 -10 L-6 0 M2 -10 L6 0"
                    stroke="var(--dl-ink)"
                    strokeWidth="3"
                    strokeLinecap="round"
                    style={{ transformOrigin: "0px -10px" }}
                  />
                </g>
              </g>
            </svg>
          </div>
          <div className="relative mt-6 min-h-[120px] flex-1">
            <div
              className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-dashed"
              style={{ bottom: "80%", borderColor: "#9fd8bf" }}
            >
              <span className="absolute -top-5 right-0 text-[10.5px] font-semibold text-[var(--dl-mint)]">Goal {state.stepsGoal / 1000}k</span>
            </div>
            <div className="absolute inset-0 grid grid-cols-7 items-end gap-2" onMouseLeave={() => setStepDay(null)}>
              {stepWeek.map((d, i) => {
                const steps = d.steps;
                const hot = stepDay === d.day;
                return (
                  <div key={d.day} className="relative flex h-full flex-col justify-end">
                    <motion.div
                      className="relative w-full cursor-pointer rounded-xl"
                      onMouseEnter={() => setStepDay(d.day)}
                      initial={{ scaleY: 0 }}
                      animate={{ scaleY: hot ? 1.03 : 1, scaleX: hot ? 1.04 : 1 }}
                      transition={{ type: "spring", stiffness: 260, damping: 22, delay: stepDay ? 0 : i * 0.04 }}
                      style={{
                        transformOrigin: "50% 100%",
                        height: `${barPct(steps)}%`,
                        transition: "height 0.7s cubic-bezier(0.22,1,0.36,1)",
                        background: !steps
                          ? "var(--dl-track)"
                          : d.today
                            ? "linear-gradient(#2fd39a, #0e9f6e)"
                            : steps >= state.stepsGoal
                              ? "linear-gradient(#a8ecd0, #5fcfa2)"
                              : "var(--dl-step-low)",
                      }}
                    />
                    {hot && (
                      <span
                        className="pointer-events-none absolute left-1/2 z-20 mb-1.5 -translate-x-1/2 rounded-lg px-2 py-1 text-[11px] font-semibold whitespace-nowrap text-white tabular-nums shadow-lg"
                        style={{
                          bottom: `${barPct(steps)}%`,
                          background: "var(--dl-solid)",
                        }}
                      >
                        {d.known ? `${steps.toLocaleString("en-US")} steps` : "No data"}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <div className="mt-1.5 grid grid-cols-7 gap-2">
            {stepWeek.map((d) => (
              <span
                key={d.day}
                className="text-center text-[11px] font-semibold"
                style={{ color: d.today ? "var(--dl-mint)" : "var(--dl-ink-3)" }}
              >
                {d.day}
              </span>
            ))}
          </div>
        </div>

        <div className={CARD}>
          <CardHead icon={Moon} tone="violet" title="Sleep" sub={wrapped("Drag the moon and the sun to set tonight's plan")} />
          <div className="relative mx-auto mt-2 max-w-[340px]">
            <svg
              ref={sleepRef}
              viewBox="0 0 340 196"
              className="block w-full overflow-visible select-none"
              aria-label={nightSet ? `Bed at ${formatHHMM(bedMin)}, wake at ${formatHHMM(wakeMin)}` : "No sleep times set yet"}
              onPointerMove={onDialMove}
            >
              <defs>
                <linearGradient id="hl-sleep" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#6a4ae8" />
                  <stop offset="100%" stopColor="#ffb86b" />
                </linearGradient>
              </defs>
              <path d="M34 176 A 136 136 0 0 1 306 176" fill="none" stroke="var(--dl-line)" strokeWidth="14" strokeLinecap="round" />
              {Array.from({ length: 15 }).map((_, i) => {
                const deg = 180 + (i / 14) * 180;
                const even = i % 2 === 0;
                const a = polar(170, 176, 120, deg);
                const b = polar(170, 176, even ? 112 : 116, deg);
                const t = polar(170, 176, 100, deg);
                return (
                  <g key={i}>
                    <path d={`M${a.x} ${a.y} L${b.x} ${b.y}`} stroke="var(--dl-line-2)" strokeWidth="1.5" strokeLinecap="round" />
                    {even && (
                      <text x={t.x} y={t.y + 4} textAnchor="middle" fontSize="10" fontWeight="600" fill="var(--dl-ink-3)">
                        {String((20 + i) % 24).padStart(2, "0")}
                      </text>
                    )}
                  </g>
                );
              })}
              {nightSet ? (
                <>
                  <path
                    d={`M${bedPt.x} ${bedPt.y} A 136 136 0 0 1 ${wakePt.x} ${wakePt.y}`}
                    fill="none"
                    stroke="url(#hl-sleep)"
                    strokeWidth="14"
                    strokeLinecap="round"
                  />
                  <text
                    x="170"
                    y="142"
                    textAnchor="middle"
                    fontSize="44"
                    fill="var(--dl-ink)"
                    style={{ fontFamily: "var(--font-dl-display)" }}
                  >
                    {Math.floor(planMin / 60)}h {planMin % 60}m
                  </text>
                  <text x="170" y="166" textAnchor="middle" fontSize="12" fontWeight="600" fill="var(--dl-ink-3)">
                    {formatHHMM(bedMin)} → {formatHHMM(wakeMin)}
                  </text>
                </>
              ) : (
                <text
                  x="170"
                  y="150"
                  textAnchor="middle"
                  fontSize="26"
                  fill="var(--dl-ink-2)"
                  style={{ fontFamily: "var(--font-dl-display)" }}
                >
                  No night set
                </text>
              )}
              <g transform={`translate(${bedPt.x} ${bedPt.y})`} {...knobProps("bed", "Bedtime", bedMin)}>
                <circle r={knob === "bed" ? 21 : 18} fill="#6a4ae8" stroke="var(--dl-surface)" strokeWidth="4" style={{ transition: "r 0.2s" }} />
                <circle r="8" fill="#fdf6d8" />
                <circle cx="4" cy="-3" r="7" fill="#6a4ae8" />
              </g>
              <g transform={`translate(${wakePt.x} ${wakePt.y})`} {...knobProps("wake", "Wake time", wakeMin)}>
                <circle r={knob === "wake" ? 21 : 18} fill="#f5a700" stroke="var(--dl-surface)" strokeWidth="4" style={{ transition: "r 0.2s" }} />
                <circle r="5" fill="var(--dl-surface)" />
                {Array.from({ length: 8 }).map((_, i) => (
                  <path key={i} d="M8 0 L11 0" stroke="var(--dl-surface)" strokeWidth="2" strokeLinecap="round" transform={`rotate(${i * 45})`} />
                ))}
              </g>
            </svg>
            <div className="mt-1 flex flex-wrap justify-center gap-2">
              {(nightSet || drafted) && (
                <>
                  <span className="dl-chip" style={{ background: "var(--dl-soft-violet)", color: "var(--dl-tone-violet)" }}>
                    <Moon className="h-3 w-3" />
                    Bed {formatHHMM(bedMin)}
                  </span>
                  <span className="dl-chip dl-chip-amber">
                    <Sun className="h-3 w-3" />
                    Wake {formatHHMM(wakeMin)}
                  </span>
                </>
              )}
              {sleptToday ? (
                <span className={`dl-chip ${planMin >= 420 ? "dl-chip-mint" : "dl-chip-coral"}`}>
                  {planMin >= 420 ? "On target" : "A bit short"}
                </span>
              ) : drafted ? (
                <button
                  type="button"
                  onClick={() => setSleepTimes(bedMin, wakeMin)}
                  className="dl-chip dl-chip-grey cursor-pointer pointer-coarse:min-h-[44px]"
                >
                  Save these times
                </button>
              ) : !nightSet ? (
                <span className="dl-chip dl-chip-grey">Not set yet</span>
              ) : (
                <button
                  type="button"
                  title="Tap to keep these times for tonight"
                  onClick={() => setSleepTimes(bedMin, wakeMin)}
                  className="dl-chip dl-chip-grey cursor-pointer"
                >
                  Not set yet
                </button>
              )}
            </div>
          </div>

          <div
            className="relative mt-5 overflow-hidden rounded-3xl"
            style={{ background: "linear-gradient(#0f1a38, #2a3a6e)" }}
          >
            <div className="flex items-center justify-between px-4 pt-3 text-[12px] font-semibold text-white/80">
              <span>Last 7 nights</span>
              <span>
                {sleepPoints.length ? `avg ${sleepAvg.toFixed(1)}h · ${goodNights} good` : "No nights recorded"}
              </span>
            </div>
            <div className="relative" onMouseLeave={() => setNight(null)}>
              <svg viewBox="0 0 340 120" className="block w-full" aria-hidden="true">
                {Array.from({ length: 28 }).map((_, i) => (
                  <circle
                    key={i}
                    className="dl-star"
                    cx={(i * 53) % 340}
                    cy={(i * 29) % 120}
                    r={0.8 + (i % 3) * 0.4}
                    fill="#fff"
                    opacity="0.5"
                    style={{ animationDelay: `${(i % 6) * 0.5}s` }}
                  />
                ))}
                <path d="M0 54 L340 54" stroke="#fff" strokeOpacity="0.25" strokeDasharray="4 6" />
                <motion.path
                  d={sleepPoints.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join(" ")}
                  fill="none"
                  stroke="#b9a6ea"
                  strokeWidth="1.5"
                  strokeOpacity="0.8"
                  initial={{ pathLength: 0 }}
                  whileInView={{ pathLength: 1 }}
                  viewport={{ once: true }}
                  transition={{ duration: 1.2, ease: "easeOut" }}
                />
                {sleepPoints.map((p, i) => {
                  const good = p.h >= 7;
                  const r = good ? 7 : 4.5;
                  const hot = night === i;
                  return (
                    <g
                      key={p.key}
                      onMouseEnter={() => setNight(i)}
                      style={{
                        cursor: "pointer",
                        transformBox: "fill-box",
                        transformOrigin: "center",
                        transform: hot ? "scale(1.25)" : "none",
                        transition: "transform 0.3s cubic-bezier(0.34,1.56,0.64,1)",
                      }}
                    >
                      <circle cx={p.x} cy={p.y} r={r * 2.4} fill={good ? "#fff4c2" : "#8fa0d8"} opacity={hot ? 0.3 : 0.15} style={{ transition: "opacity 0.2s" }} />
                      <path
                        className={good ? "dl-star" : undefined}
                        d={starPath(p.x, p.y, r)}
                        fill={good ? "#ffe9a8" : "#9aa8d6"}
                        style={{ animationDelay: `${i * 0.4}s` }}
                      />
                    </g>
                  );
                })}
              </svg>
              {night !== null && sleepPoints[night] && (
                <span
                  className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg px-2 py-1 text-[11px] font-semibold whitespace-nowrap text-white shadow-lg"
                  style={{
                    left: `clamp(52px, ${(sleepPoints[night].x / 340) * 100}%, calc(100% - 52px))`,
                    top: `calc(${(sleepPoints[night].y / 120) * 100}% - 14px)`,
                    background: "#0e1530",
                  }}
                >
                  {sleepPoints[night].day} night · {sleepPoints[night].h}h
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Plate + Meals */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className={CARD}>
          <CardHead
            icon={Utensils}
            tone="sun"
            title="Today's plate"
            sub={wrapped(`${plateTotal} of ${PLATE_MAX} portions · tap the plate to add one`)}
          />
          <div className="my-auto flex flex-wrap items-center justify-center gap-5">
            <svg viewBox="0 0 240 240" className="block w-[220px] shrink-0" aria-label="Plate" onMouseLeave={() => setPlateKey(null)}>
              <circle cx="120" cy="126" r="114" fill="#0e1530" opacity="0.06" />
              <circle cx="120" cy="120" r="114" fill="var(--dl-plate)" stroke="var(--dl-line)" strokeWidth="2" />
              <circle cx="120" cy="120" r="96" fill="var(--dl-surface-2)" />
              {PLATE.map((p) => {
                const val = state.plate[p.k];
                return (
                  <g
                    key={p.k}
                    role="button"
                    tabIndex={0}
                    aria-label={`${p.label}: ${val} of ${p.max}`}
                    className="outline-none"
                    style={{ cursor: "pointer" }}
                    onMouseEnter={() => setPlateKey(p.k)}
                    onFocus={() => setPlateKey(p.k)}
                    onBlur={() => setPlateKey(null)}
                    onClick={(e) => fillPlate(e, p)}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter" && e.key !== " ") return;
                      e.preventDefault();
                      fillPlate(e, p);
                    }}
                  >
                    <path
                      d={wedgePath(92, p.start)}
                      fill={`var(--dl-soft-${p.tone})`}
                      stroke={plateKey === p.k ? p.color : "transparent"}
                      strokeWidth="2"
                      strokeDasharray="4 4"
                    />
                    <motion.path
                      fill={p.color}
                      initial={false}
                      animate={{ d: wedgePath(val ? 22 + (70 * val) / p.max : 23, p.start), opacity: val ? 0.92 : 0 }}
                      transition={{ type: "spring", stiffness: 180, damping: 18 }}
                    />
                    {Array.from({ length: p.max }).map((_, i) => {
                      const pt = polar(120, 120, 34 + i * 20, p.start + 45);
                      return (
                        <circle
                          key={i}
                          cx={pt.x}
                          cy={pt.y}
                          r="3"
                          fill={i < val ? "#fff" : p.color}
                          opacity={i < val ? 0.9 : 0.35}
                          pointerEvents="none"
                        />
                      );
                    })}
                  </g>
                );
              })}
              <circle cx="120" cy="120" r="20" fill="var(--dl-plate)" />
              <text x="120" y="125" textAnchor="middle" fontSize="15" fontWeight="700" fill="var(--dl-ink)">
                {Math.round((plateTotal / PLATE_MAX) * 100)}%
              </text>
            </svg>
            <div className="min-w-[150px] flex-1 space-y-2.5" onMouseLeave={() => setPlateKey(null)}>
              {PLATE.map((p) => (
                <button
                  key={p.k}
                  type="button"
                  className="dl-row block w-full cursor-pointer text-left"
                  onMouseEnter={() => setPlateKey(p.k)}
                  onClick={(e) => fillPlate(e, p)}
                >
                  <span className="flex items-center justify-between text-[13px]">
                    <span className="flex items-center gap-2 font-semibold">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: p.color }} />
                      {p.label}
                    </span>
                    <span className="text-[var(--dl-ink-3)] tabular-nums">
                      {state.plate[p.k]}/{p.max}
                    </span>
                  </span>
                  <span
                    className="mt-1 block h-1.5 overflow-hidden rounded-full"
                    style={{ background: `var(--dl-soft-${p.tone})` }}
                  >
                    <span
                      className="block h-full rounded-full transition-[width] duration-500"
                      style={{ background: p.color, width: `${(state.plate[p.k] / p.max) * 100}%` }}
                    />
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className={CARD}>
          <CardHead
            icon={ShoppingBasket}
            tone="green"
            title={demo ? "This week's meals" : "Meal ideas"}
            sub={wrapped("Tap a meal to add it to the list")}
            right={
              <span className="dl-chip dl-chip-grey tabular-nums">
                {groceries.filter((g) => g.done).length}/{groceries.length} in basket
              </span>
            }
          />
          <div className="flex gap-2 overflow-x-auto pb-1">
            {WEEK_MEALS.map((m) => {
              const on = meals.includes(m.id);
              return (
                <motion.button
                  key={m.id}
                  type="button"
                  aria-pressed={on}
                  title={on ? "In the plan. Tap to drop it." : "Tap to add to the plan"}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => setPlannedMeals(on ? meals.filter((x) => x !== m.id) : [...meals, m.id])}
                  className="w-[104px] shrink-0 cursor-pointer rounded-2xl border p-2.5 text-left transition-colors"
                  style={{
                    borderColor: on ? "transparent" : "var(--dl-line)",
                    background: on ? "var(--dl-mint-soft)" : "var(--dl-surface)",
                  }}
                >
                  {/* A weekday would make it this person's own plan */}
                  {demo && (
                    <p
                      className="text-[11px] font-bold tracking-wider uppercase"
                      style={{ color: m.id === WEEK_MEALS[todayIdx].id ? "var(--dl-primary)" : "var(--dl-ink-3)" }}
                    >
                      {m.d}
                    </p>
                  )}
                  <p
                    className={`mt-0.5 line-clamp-2 text-[12.5px] leading-snug font-semibold ${
                      on ? "" : "text-[var(--dl-ink-3)]"
                    }`}
                  >
                    {m.name}
                  </p>
                </motion.button>
              );
            })}
          </div>
          <p className="dl-eyebrow mt-4 mb-2">Grocery list · made from the plan</p>
          {groceries.length === 0 && (
            <p className="py-3 text-[13px] text-[var(--dl-ink-3)]">Tap a meal above and its groceries land here.</p>
          )}
          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
            <AnimatePresence initial={false} mode="popLayout">
              {groceries.map(({ text, done }) => (
                <motion.div
                  layout
                  key={text}
                  className="min-w-0"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.15 } }}
                  transition={{ type: "spring", stiffness: 360, damping: 30 }}
                >
                  <button
                    type="button"
                    aria-pressed={done}
                    onClick={(e) => {
                      toggleGrocery(text);
                      if (!done) triggerBurst(e, "In the basket", 740);
                    }}
                    className="dl-row flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-xl px-2 py-1.5 text-left hover:bg-[var(--dl-surface-2)]"
                  >
                    <span className="dl-check" data-on={done}>
                      {done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                    </span>
                    <span
                      className={`truncate text-[13.5px] ${
                        done ? "text-[var(--dl-ink-3)] line-through" : "font-medium"
                      }`}
                    >
                      {text}
                    </span>
                  </button>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </ViewRoot>
  );
}
