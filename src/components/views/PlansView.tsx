"use client";

import React, { useLayoutEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  Check,
  CheckSquare,
  Mountain,
  Plane,
  Plus,
  Sparkles,
  Target,
  Trash2,
} from "lucide-react";
import { TONE_HEX } from "@/lib/seed";
import { newId, usePlanner } from "@/lib/store";
import {
  WEEKDAY_SHORT,
  addDays,
  diffDays,
  formatDayMonth,
  fromKey,
  weekKeys,
  weekStart,
  weekdayIndex,
} from "@/lib/dates";
import { recordFor } from "@/lib/day";
import { useFollowToday } from "./useFollowToday";
import { MiniRing } from "@/components/shared/MiniRing";
import { WeeklyReviewModal } from "@/components/shell/WeeklyReviewModal";
import { GoalDetailDrawer } from "@/components/shared/Drawers";
import { announce } from "@/components/shared/announce";
import { triggerBurst } from "@/components/shared/ConfettiBurst";
import { GoalItem, ToneKey } from "@/lib/types";

const FLAG_POSITIONS = [
  { x: 108, y: 274 },
  { x: 236, y: 224 },
  { x: 332, y: 168 },
  { x: 406, y: 128 },
];

/** The demo's year of ticked milestones. */
const DEMO_MONTHS = [
  { m: "Jan", count: 2 },
  { m: "Feb", count: 3 },
  { m: "Mar", count: 1 },
  { m: "Apr", count: 4 },
  { m: "May", count: 3 },
  { m: "Jun", count: 5 },
  { m: "Jul", count: 2 },
  { m: "Aug", count: 4 },
  { m: "Sep", count: 6 },
  { m: "Oct", count: 3 },
  { m: "Nov", count: 5 },
  { m: "Dec", count: 3 },
];

/** The drawing on a trip's postcard: a beach for blue and coral trips, hills for green ones, a palace for the rest. */
const postcardArt = (tone: ToneKey) =>
  tone === "sky" || tone === "blue" || tone === "coral" ? "beach" : tone === "green" ? "hills" : "palace";

interface WeekChip {
  id: string;
  t: string;
  c: string;
}
/** ISO week number: the week belongs to the year of its Thursday. */
function weekNumber(key: string) {
  const thursday = addDays(weekStart(key), 3);
  return Math.floor(diffDays(`${thursday.slice(0, 4)}-01-01`, thursday) / 7) + 1;
}

const FULL_DAY_PLANS = 4;

// Gently rising S-curve for the mini road, in a 100×26 viewBox
const roadPoint = (t: number) => ({
  x: 4 + 92 * t,
  y: 21 - 16 * t - 5.5 * Math.sin(2 * Math.PI * t),
});
const ROAD_PATH = Array.from({ length: 25 }, (_, i) => {
  const { x, y } = roadPoint(i / 24);
  return `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
}).join(" ");

function MiniRoad({ items }: { items: WeekChip[] }) {
  return (
    <svg viewBox="0 0 100 26" className="block w-full" aria-hidden="true">
      <path d={ROAD_PATH} fill="none" stroke="var(--dl-line)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <path d={ROAD_PATH} fill="none" stroke="var(--dl-surface)" strokeWidth="1.3" strokeDasharray="3 3.5" strokeLinecap="round" />
      {items.map((item, i) => {
        const { x, y } = roadPoint((i + 1) / (items.length + 1));
        return (
          <circle
            key={item.id}
            cx={x.toFixed(1)}
            cy={y.toFixed(1)}
            r="3.6"
            fill={item.c}
            stroke="var(--dl-surface)"
            strokeWidth="1.3"
          />
        );
      })}
    </svg>
  );
}

export function PlansView() {
  const {
    state,
    selectGoal,
    toggleMilestone,
    addGoal,
    setActiveView,
    todayKey,
    setWeekPlan,
    moveWeekPlanChip,
    togglePacked,
    showToast,
    dismissToast,
  } = usePlanner();
  const [subTab, setSubTab] = useState<"goals" | "trips" | "week" | "review">("goals");
  const [reviewOpen, setReviewOpen] = useState(false);
  const [drawerGoal, setDrawerGoal] = useState<GoalItem | null>(null);
  const [addingGoal, setAddingGoal] = useState(false);
  const [goalDraft, setGoalDraft] = useState("");
  const [flippedCards, setFlippedCards] = useState<Record<string, boolean>>({});
  const [planInput, setPlanInput] = useState("");
  const [planDay, setPlanDay] = useFollowToday(todayKey);
  const [dragChipId, setDragChipId] = useState<string | null>(null);
  // The chip whose "move to" list is open (the tap alternative to dragging)
  const [movingChipId, setMovingChipId] = useState<string | null>(null);
  // A moved chip is drawn again in another column, so focus has to follow it
  const refocusChip = useRef<{ id: string; old: Element | null } | null>(null);
  useLayoutEffect(() => {
    const wanted = refocusChip.current;
    if (!wanted) return;
    const copy = document.querySelector<HTMLElement>(`[data-chip="${CSS.escape(wanted.id)}"]`);
    if (!copy || copy === wanted.old) return;
    copy.focus();
    refocusChip.current = null;
  });
  const [dropDay, setDropDay] = useState<string | null>(null);
  const [hoveredMsIdx, setHoveredMsIdx] = useState<number | null>(null);

  const selectedGoal =
    state.goals.find((g) => g.id === state.selectedGoalId) ??
    state.goals[0] ?? { id: "", shortTitle: "", title: "No goals yet", tagline: "Tap New goal to add the first.", tone: "blue" as const, milestones: [] };

  const totalMilestones = state.goals.reduce((s, g) => s + g.milestones.length, 0);
  const doneMilestones = state.goals.reduce(
    (s, g) => s + g.milestones.filter((m) => m.done).length,
    0
  );
  const overallPct = Math.round((doneMilestones / Math.max(1, totalMilestones)) * 100);

  // A planner does not store when a milestone was ticked: outside the demo they
  // count as this month, as they do in the goal's drawer
  const thisMonth = fromKey(todayKey).getMonth();
  const isDemo = state.goals.some((g) => /^goal\d$/.test(g.id));
  const months = isDemo
    ? DEMO_MONTHS
    : DEMO_MONTHS.map(({ m }, i) => ({ m, count: i === thisMonth ? doneMilestones : 0 }));
  const barTop = Math.max(6, 2 * Math.ceil(Math.max(...months.map((m) => m.count)) / 2));

  // Running cumulative total for line chart overlay
  const cumulativePts = months.reduce<number[]>((acc, m) => {
    const prev = acc.length ? acc[acc.length - 1] : 0;
    acc.push(prev + m.count);
    return acc;
  }, []);
  const totalSteps = cumulativePts[cumulativePts.length - 1];
  const maxCum = totalSteps || 1;

  const weekDates = weekKeys(todayKey);
  const weekPlan = weekDates.map((key, i) => ({
    key,
    day: WEEKDAY_SHORT[i],
    num: fromKey(key).getDate(),
    today: key === todayKey,
    items: state.weekPlan[key] ?? [],
  }));
  const planDate = weekDates.includes(planDay) ? planDay : todayKey;

  const moveChip = (id: string, title: string, to: string) => {
    moveWeekPlanChip(id, to);
    announce(`${title} moved to ${WEEKDAY_SHORT[weekdayIndex(to)]} ${formatDayMonth(to)}`);
  };

  // Undo adds to the list as it is by then, not as it was
  const planNow = useRef(state.weekPlan);
  useLayoutEffect(() => {
    planNow.current = state.weekPlan;
  }, [state.weekPlan]);

  const removeChip = (chip: WeekChip, day: string) => {
    setMovingChipId(null);
    setWeekPlan(day, (state.weekPlan[day] ?? []).filter((c) => c.id !== chip.id));
    announce(`${chip.t} removed`);
    showToast({
      title: "Plan removed",
      subtitle: chip.t,
      tone: "coral",
      icon: "check",
      action: {
        label: "Undo",
        run: () => {
          setWeekPlan(day, [...(planNow.current[day] ?? []), chip]);
          dismissToast();
        },
      },
    });
  };

  const renameChip = (chip: WeekChip, day: string, title: string) => {
    if (!title.trim() || title.trim() === chip.t) return;
    setWeekPlan(day, (state.weekPlan[day] ?? []).map((c) => (c.id === chip.id ? { ...c, t: title.trim() } : c)));
  };

  const addWeekChip = (e: React.FormEvent) => {
    e.preventDefault();
    if (!planInput.trim()) return;
    setWeekPlan(planDate, [
      ...(state.weekPlan[planDate] ?? []),
      { id: newId("w"), t: planInput.trim(), c: "#3451e8" },
    ]);
    setPlanInput("");
  };

  const weekPlanCount = weekPlan.reduce((n, d) => n + d.items.length, 0);

  const postcards = state.trips.map((trip) => {
    const iso = addDays(todayKey, trip.daysAway);
    return {
      ...trip,
      art: postcardArt(trip.tone),
      days: Math.max(0, trip.daysAway),
      stamp: formatDayMonth(iso).split(" ")[1].toUpperCase(),
      date: `${formatDayMonth(iso)} ${iso.slice(0, 4)}`,
    };
  });
  const nextTrip = postcards.filter((c) => c.daysAway >= 0).sort((a, b) => a.daysAway - b.daysAway)[0];

  const thisWeek = weekStart(todayKey);
  const savedReviews = Object.entries(state.weeklyReviews)
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, 2)
    .map(([start, review]) => {
      const records = weekKeys(start).flatMap((k) => recordFor(state, k) ?? []);
      const ticks = records.reduce((n, r) => n + r.habitsDone.length, 0);
      const possible = records.length * state.habits.length;
      return {
        start,
        review,
        metrics: records.length
          ? [
              { label: "Tasks", value: String(records.reduce((n, r) => n + r.tasks.filter((t) => t.done).length, 0)) },
              { label: "Focus", value: `${(records.reduce((n, r) => n + r.focusMinutes, 0) / 60).toFixed(1)}h` },
              { label: "Habits", value: possible ? `${Math.min(100, Math.round((ticks / possible) * 100))}%` : "–" },
            ]
          : [],
      };
    });

  return (
    <div className="space-y-5 max-w-[1040px] mx-auto anim-in">
      {/* Header */}
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="dl-eyebrow">PLANS</div>
          <h1 className="dl-font-display text-[44px] sm:text-[52px] leading-[1.02] tracking-[-0.02em] text-[var(--dl-ink)] mt-1">
            Your year, step by step
          </h1>
          <p className="mt-2 max-w-[540px] text-[14px] text-[var(--dl-ink-2)]">
            What you want to achieve: goals as flags up the mountain, trips on postcards, and a
            weekly look back.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setReviewOpen(true)}
            className="dl-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[12.5px] font-semibold cursor-pointer shadow-sm"
          >
            <CheckSquare className="h-3.5 w-3.5" />
            Weekly review
          </button>
          <button
            type="button"
            onClick={() => setSubTab("trips")}
            className="dl-btn-ghost inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[12.5px] font-semibold cursor-pointer"
          >
            <Plane className="h-3.5 w-3.5 text-[var(--dl-primary)]" />
            {nextTrip
              ? `${nextTrip.title} ${nextTrip.days === 0 ? "today" : `in ${nextTrip.days} ${nextTrip.days === 1 ? "day" : "days"}`}`
              : "Trips & events"}
          </button>
        </div>
      </header>

      {/* Sub-tabs */}
      <div role="tablist" aria-label="Plans sections" className="inline-flex flex-wrap items-center gap-1 rounded-[22px] border border-[var(--dl-line)] bg-[var(--dl-surface)] p-1">
        {[
          { id: "goals", label: "Goals", count: state.goals.length },
          { id: "trips", label: "Trips & events", count: postcards.length },
          { id: "week", label: "This week" },
          { id: "review", label: "Weekly review" },
        ].map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={subTab === t.id}
            type="button"
            onClick={() => setSubTab(t.id as typeof subTab)}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[12.5px] font-semibold transition-colors cursor-pointer ${
              subTab === t.id
                ? "bg-[var(--dl-ink)] text-[var(--dl-bg)]"
                : "text-[var(--dl-ink-2)] hover:text-[var(--dl-ink)]"
            }`}
          >
            {t.label}
            {t.count !== undefined && <span className="opacity-70">{t.count}</span>}
          </button>
        ))}
      </div>

      {subTab === "goals" && (
        <>
          {/* Mountain Hero Card */}
          <section className="dl-card overflow-hidden grid grid-cols-1 lg:grid-cols-12">
            <div className="relative lg:col-span-8 min-h-[340px] overflow-hidden bg-gradient-to-b from-[#7cb9ff] via-[#b5d7ff] to-[#d9eeff]">
              <svg
                viewBox="0 0 600 360"
                preserveAspectRatio="xMidYMax slice"
                className="h-full w-full block"
              >
                <defs>
                  <linearGradient id="mtnSky" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6eb0f7" />
                    <stop offset="65%" stopColor="#a9d1ff" />
                    <stop offset="100%" stopColor="#dceeff" />
                  </linearGradient>
                </defs>
                <rect width="600" height="360" fill="url(#mtnSky)" />
                <polygon points="0,300 180,145 360,300" fill="#a2b4de" opacity="0.55" />
                <polygon points="240,300 440,120 620,300" fill="#89a1d4" opacity="0.5" />
                <g className="anim-drift-a" opacity="0.82">
                  <path d="M50 80 h76 a12 12 0 0 0 -6 -22 a18 18 0 0 0 -30 -8 a14 14 0 0 0 -28 10 a10 10 0 0 0 -12 20 Z" fill="#fff" />
                </g>
                <polygon points="-20,360 492,54 620,360" fill="#6f80bc" />
                <polygon points="492,54 620,360 426,360" fill="#5b6ba3" opacity="0.45" />
                <polygon points="492,54 432,102 458,110 476,94 498,108 528,114" fill="#ffffff" />
                <path d="M0 308 Q 200 282 400 315 T 620 296 L620 360 L0 360 Z" fill="#4f9d5a" />
                <path
                  d="M40 338 Q 140 278 250 220 T 482 82"
                  fill="none"
                  stroke="#eef2fb"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray="10 10"
                />
                <g transform="translate(492, 54)" className="anim-flag anim-flag-on">
                  <line x1="0" y1="0" x2="0" y2="-32" stroke="#0e1530" strokeWidth="2.5" />
                  <polygon points="0,-32 24,-25 0,-18" fill="#ffc53d" className="flag-cloth" />
                  <text x="-38" y="-12" fontSize="12" fontWeight="700" fill="#0e1530">
                    2027
                  </text>
                </g>
                {state.goals.slice(0, 4).map((goal, idx) => {
                  const pos = FLAG_POSITIONS[idx];
                  const done = goal.milestones.filter((m) => m.done).length;
                  const pct = Math.round((done / Math.max(1, goal.milestones.length)) * 100);
                  const active = goal.id === selectedGoal.id;
                  return (
                    <g
                      key={goal.id}
                      transform={`translate(${pos.x}, ${pos.y})`}
                      onClick={() => selectGoal(goal.id)}
                      className={`anim-flag ${active ? "anim-flag-on" : ""}`}
                    >
                      <circle r="7" fill="#fff" stroke={TONE_HEX[goal.tone]} strokeWidth="3" />
                      <line x1="0" y1="0" x2="0" y2="-48" stroke="#1f2744" strokeWidth="2.5" />
                      <polygon
                        points="0,-48 34,-38 0,-26"
                        fill={TONE_HEX[goal.tone]}
                        className="flag-cloth"
                      />
                      <g transform="translate(-44, -78)">
                        <rect width="128" height="24" rx="12" fill="#ffffff" opacity="0.96" />
                        <text
                          x="64"
                          y="16"
                          textAnchor="middle"
                          fontSize="11"
                          fontWeight="600"
                          fill="#0e1530"
                        >
                          {pct}% · {goal.shortTitle}
                        </text>
                      </g>
                    </g>
                  );
                })}
                <g transform="translate(268, 212)">
                  <g className="anim-climber">
                    <line x1="-10" y1="22" x2="-4" y2="0" stroke="#4a3728" strokeWidth="2.2" />
                    <line x1="-2" y1="6" x2="-6" y2="18" stroke="#1e2b4d" strokeWidth="2.6" strokeLinecap="round" />
                    <line x1="3" y1="6" x2="7" y2="18" stroke="#1e2b4d" strokeWidth="2.6" strokeLinecap="round" />
                    <rect x="-5" y="-12" width="11" height="17" rx="4" fill="#e5486a" />
                    <rect x="-11" y="-11" width="7" height="12" rx="2" fill="#3451e8" />
                    <circle cx="0" cy="-19" r="6" fill="#e8b48f" />
                    <path d="M-6 -20 q6 -7 12 0" fill="#2b1d16" />
                  </g>
                </g>
                {/* Cute start cottage matching SmartDuke */}
                <g transform="translate(76, 282)">
                  <rect x="-15" y="14" width="30" height="22" rx="2" fill="#ffffff" />
                  <polygon points="-20,14 0,0 20,14" fill="#ff7854" />
                  <rect x="-5" y="23" width="10" height="13" rx="1.5" fill="#3451e8" />
                  <rect x="6" y="19" width="5" height="5" rx="1" fill="#ffc53d" />
                </g>
              </svg>
              <div className="absolute top-4 left-4 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3.5 py-1.5 text-[12px] font-semibold text-[#0e1530] shadow-sm">
                <Mountain className="h-3.5 w-3.5 text-[#3451e8]" />
                {overallPct}% of the way up
              </div>
            </div>

            <div className="lg:col-span-4 p-5 md:p-6 flex flex-col justify-between bg-[var(--dl-surface)] border-t lg:border-t-0 lg:border-l border-[var(--dl-line)]">
              <div>
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--dl-soft-green)] text-[var(--dl-mint)]">
                    <Mountain className="h-[18px] w-[18px]" />
                  </span>
                  <div>
                    <h2 className="dl-label">Goals 2027</h2>
                    <p className="text-[12px] text-[var(--dl-ink-2)]">
                      {state.goals.length} goals · tap a flag or a name
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-1.5">
                  {state.goals.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => selectGoal(g.id)}
                      className={`rounded-full px-3 py-1 text-[11.5px] font-semibold transition-colors cursor-pointer ${
                        g.id === selectedGoal.id
                          ? "bg-[var(--dl-ink)] text-[var(--dl-bg)]"
                          : "border border-[var(--dl-line)] text-[var(--dl-ink-2)] hover:bg-[var(--dl-surface-2)]"
                      }`}
                    >
                      {g.shortTitle}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setAddingGoal((v) => !v)}
                    className="rounded-full border border-dashed border-[var(--dl-primary)] px-3 py-1 text-[11.5px] font-semibold text-[var(--dl-primary)] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    New goal
                  </button>
                </div>

                {addingGoal && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!goalDraft.trim()) return;
                      addGoal(goalDraft.trim(), "One step at a time");
                      setGoalDraft("");
                      setAddingGoal(false);
                    }}
                    className="mt-3 flex gap-2"
                  >
                    <input
                      value={goalDraft}
                      onChange={(e) => setGoalDraft(e.target.value)}
                      aria-label="Goal title"
                      placeholder="Goal title…"
                      className="dl-input h-9 text-[12.5px]"
                    />
                    <button
                      type="submit"
                      className="dl-btn-primary h-9 rounded-full px-3 text-[12px] font-semibold cursor-pointer"
                    >
                      Add
                    </button>
                  </form>
                )}

                <div className="mt-5 flex items-start justify-between gap-2">
                  <div>
                    <h3 className="dl-font-display text-[26px] leading-tight text-[var(--dl-ink)]">
                      {selectedGoal.title}
                    </h3>
                    <p className="text-[12.5px] text-[var(--dl-ink-2)]">{selectedGoal.tagline}</p>
                  </div>
                  {selectedGoal.id && (
                    <button
                      type="button"
                      onClick={() => setDrawerGoal(selectedGoal)}
                      className="dl-btn-ghost inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold shrink-0 cursor-pointer hover:border-[var(--dl-primary)]"
                    >
                      <ArrowUpRight className="h-3 w-3" />
                      Open
                    </button>
                  )}
                </div>

                <div className="mt-3 h-1.5 w-full rounded-full bg-[var(--dl-track)] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.round(
                        (selectedGoal.milestones.filter((m) => m.done).length /
                          Math.max(1, selectedGoal.milestones.length)) *
                          100
                      )}%`,
                      background: TONE_HEX[selectedGoal.tone],
                    }}
                  />
                </div>

                <div className="mt-4 space-y-2.5">
                  {selectedGoal.milestones.map((ms) => (
                    <button
                      key={ms.id}
                      type="button"
                      onClick={(e) => {
                        toggleMilestone(selectedGoal.id, ms.id);
                        if (!ms.done) triggerBurst(e, "Milestone! 🎯", 740);
                      }}
                      className="flex w-full items-center gap-2.5 text-left cursor-pointer group"
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-all ${
                          ms.done
                            ? "border-[var(--dl-mint)] bg-[var(--dl-mint)] text-white"
                            : "border-[var(--dl-line-2)] group-hover:border-[var(--dl-primary)]"
                        }`}
                      >
                        {ms.done && <Check className="h-3 w-3" strokeWidth={3} />}
                      </span>
                      <span
                        className={`text-[13px] ${
                          ms.done
                            ? "line-through text-[var(--dl-ink-3)]"
                            : "text-[var(--dl-ink)] font-medium"
                        }`}
                      >
                        {ms.text}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Lower 2-col */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="dl-card p-5 md:p-6 lg:col-span-5">
              <div className="flex items-center gap-3 mb-4">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--dl-soft-green)] text-[var(--dl-mint)]">
                  <Target className="h-[18px] w-[18px]" />
                </span>
                <div>
                  <h2 className="dl-label">At a glance</h2>
                  <p className="text-[12px] text-[var(--dl-ink-2)]">
                    Every goal, one line each · tap to open
                  </p>
                </div>
              </div>
              <div className="space-y-3">
                {state.goals.map((g) => {
                  const done = g.milestones.filter((m) => m.done).length;
                  const pct = Math.round((done / Math.max(1, g.milestones.length)) * 100);
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        selectGoal(g.id);
                        setDrawerGoal(g);
                      }}
                      className="flex w-full items-center gap-3 rounded-2xl p-2.5 text-left hover:bg-[var(--dl-surface-2)] transition-colors cursor-pointer"
                    >
                      <MiniRing value={pct / 100} size={42} stroke={4} color={TONE_HEX[g.tone]}>
                        <span className="text-[10.5px] font-bold text-[var(--dl-ink)]">{pct}%</span>
                      </MiniRing>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-semibold text-[var(--dl-ink)] truncate">
                          {g.title}
                        </div>
                        <div className="text-[11px] text-[var(--dl-ink-3)]">
                          {done} of {g.milestones.length} milestones
                        </div>
                      </div>
                      <div className="w-16 h-1.5 rounded-full bg-[var(--dl-track)] overflow-hidden shrink-0">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${pct}%`, background: TONE_HEX[g.tone] }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Milestones this year WITH running total line overlay */}
            <div className="dl-card p-5 md:p-6 lg:col-span-7 flex flex-col justify-between">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--dl-soft-violet)] text-[var(--dl-tone-violet)]">
                    <BarChart3 className="h-[18px] w-[18px]" />
                  </span>
                  <div>
                    <h2 className="dl-label">Milestones this year</h2>
                    <p className="text-[12px] text-[var(--dl-ink-2)]">
                      Bars: ticked each month · line: running total
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <span className="dl-font-display text-[32px] leading-none text-[var(--dl-ink)]">
                    {totalSteps}
                  </span>
                  <span className="text-[11px] text-[var(--dl-ink-3)] ml-1">steps</span>
                </div>
              </div>

              <svg
                viewBox="0 0 600 205"
                className="w-full h-[200px] mt-4 overflow-visible"
                onMouseLeave={() => setHoveredMsIdx(null)}
              >
                <defs>
                  <linearGradient id="mcBarGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#9a7dff" />
                    <stop offset="100%" stopColor="#6a4ae8" />
                  </linearGradient>
                  <linearGradient id="mcAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#3451e8" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#3451e8" stopOpacity="0" />
                  </linearGradient>
                </defs>
                {[0, barTop / 2, barTop].map((tick) => {
                  const y = 174 - (tick / barTop) * 145;
                  return (
                    <g key={tick}>
                      <line x1="24" y1={y} x2="588" y2={y} stroke="var(--dl-line)" strokeWidth="1" />
                      <text x="14" y={y + 4} textAnchor="end" fontSize="10" fill="var(--dl-ink-3)">
                        {tick}
                      </text>
                    </g>
                  );
                })}

                {/* Area gradient under running total */}
                <polygon
                  points={`40,174 ${cumulativePts
                    .map((val, i) => `${40 + i * 46},${174 - (val / maxCum) * 145}`)
                    .join(" ")} ${40 + (cumulativePts.length - 1) * 46},174`}
                  fill="url(#mcAreaGrad)"
                />

                {/* Bars */}
                {months.map((bar, i) => {
                  const x = 40 + i * 46;
                  const h = (bar.count / barTop) * 145;
                  const isHov = hoveredMsIdx === i;
                  const dim = hoveredMsIdx !== null && !isHov;
                  return (
                    <g
                      key={bar.m}
                      onMouseEnter={() => setHoveredMsIdx(i)}
                      style={{ cursor: "pointer" }}
                    >
                      <rect x={x - 20} y="16" width="40" height="175" fill="transparent" />
                      {isHov && (
                        <line
                          x1={x}
                          y1="14"
                          x2={x}
                          y2="174"
                          stroke="#7c5cff"
                          strokeWidth="1.2"
                          strokeDasharray="4 4"
                          opacity="0.55"
                        />
                      )}
                      <rect
                        x={x - 10}
                        y={174 - h}
                        width="20"
                        height={h}
                        rx="6"
                        fill={i === thisMonth ? "#ef5d7c" : "url(#mcBarGrad)"}
                        opacity={dim ? 0.35 : 1}
                        className="dl-bar-rise"
                        style={{ animationDelay: `${i * 35}ms`, transition: "opacity 0.16s ease" }}
                      />
                      {isHov && (
                        <g transform={`translate(${Math.min(532, Math.max(66, x))}, ${Math.max(12, 174 - h - 28)})`}>
                          <rect x="-56" y="-18" width="112" height="36" rx="10" fill="#0e1530" />
                          <text x="0" y="-3" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#fff">
                            {bar.m}
                          </text>
                          <text x="0" y="11" textAnchor="middle" fontSize="10" fill="#c8d2f0">
                            {bar.count} ticked · {cumulativePts[i]} total
                          </text>
                        </g>
                      )}
                      <text
                        x={x}
                        y="194"
                        textAnchor="middle"
                        fontSize="10.5"
                        fontWeight={isHov || i === 11 ? "700" : "400"}
                        fill={i === 11 ? "#e5486a" : isHov ? "var(--dl-ink)" : "var(--dl-ink-3)"}
                      >
                        {bar.m}
                      </text>
                    </g>
                  );
                })}

                {/* Cumulative running total line */}
                <polyline
                  points={cumulativePts
                    .map((val, i) => `${40 + i * 46},${174 - (val / maxCum) * 145}`)
                    .join(" ")}
                  fill="none"
                  stroke="#3451e8"
                  strokeWidth="2.4"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {cumulativePts.map((val, i) => (
                  <circle
                    key={i}
                    cx={40 + i * 46}
                    cy={174 - (val / maxCum) * 145}
                    r="3.5"
                    fill="#ffffff"
                    stroke="#3451e8"
                    strokeWidth="2"
                  />
                ))}
              </svg>
            </div>
          </section>
        </>
      )}

      {/* Trips & events — 3D Illustrated Flippable Postcards */}
      {subTab === "trips" && (
        <section className="dl-card p-5 md:p-6 space-y-5">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--dl-soft-sky)] text-[var(--dl-sky)]">
              <Plane className="h-[18px] w-[18px]" />
            </span>
            <div>
              <h2 className="dl-label">Trips &amp; events</h2>
              <p className="text-[12px] text-[var(--dl-ink-2)]">
                Tap a postcard to flip it to the packing list
              </p>
            </div>
          </div>

          {postcards.length === 0 && (
            <div className="rounded-2xl border border-dashed border-[var(--dl-line)] bg-[var(--dl-surface-2)]/50 p-6 text-center text-[13px] text-[var(--dl-ink-3)]">
              No trips planned yet.
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {postcards.map((card) => {
              const flipped = !!flippedCards[card.id];
              return (
                <div key={card.id} className="perspective-1000 h-[280px]">
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() =>
                      setFlippedCards((p) => ({ ...p, [card.id]: !p[card.id] }))
                    }
                    onKeyDown={(e) => {
                      // A key pressed on the packing list is meant for its buttons
                      if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
                      e.preventDefault();
                      setFlippedCards((p) => ({ ...p, [card.id]: !p[card.id] }));
                    }}
                    className="relative h-full w-full transform-style-3d transition-transform duration-500 cursor-pointer"
                    style={{ transform: flipped ? "rotateY(180deg)" : "rotateY(0deg)" }}
                  >
                    {/* Front Postcard */}
                    <div className="dl-light absolute inset-0 overflow-hidden rounded-[22px] backface-hidden shadow-md">
                      {card.art === "beach" && (
                        <svg viewBox="0 0 320 280" preserveAspectRatio="xMidYMid slice" className="h-full w-full">
                          <defs>
                            <linearGradient id="goaSky" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#ffbfa3" />
                              <stop offset="100%" stopColor="#ffe5ab" />
                            </linearGradient>
                          </defs>
                          <rect width="320" height="280" fill="url(#goaSky)" />
                          <circle cx="290" cy="145" r="46" fill="#ffd86e" />
                          <rect y="150" width="320" height="130" fill="#4aaee5" />
                          <path d="M0 175 Q 80 162 160 175 T 320 175 V280 H0 Z" fill="#2e88d4" className="anim-wave" />
                          <path d="M0 220 Q 120 198 320 232 V280 H0 Z" fill="#f7d68d" />
                          {/* Sailboat */}
                          <polygon points="236,158 236,130 256,154" fill="#fff" />
                          <path d="M222 158 h34 l-6 8 h-22 Z" fill="#3a4a7a" />
                          {/* Palm tree */}
                          <g className="anim-sway">
                            <path d="M36 226 Q 48 160 40 94" stroke="#6d4c36" strokeWidth="7" fill="none" strokeLinecap="round" />
                            <path d="M40 94 Q 10 86 -4 114" stroke="#18995a" strokeWidth="8" fill="none" strokeLinecap="round" />
                            <path d="M40 94 Q 68 74 96 92" stroke="#1fad66" strokeWidth="8" fill="none" strokeLinecap="round" />
                            <path d="M40 94 Q 72 104 88 128" stroke="#12804a" strokeWidth="7" fill="none" strokeLinecap="round" />
                          </g>
                        </svg>
                      )}
                      {card.art === "palace" && (
                        <svg viewBox="0 0 320 280" preserveAspectRatio="xMidYMid slice" className="h-full w-full">
                          <defs>
                            <linearGradient id="udSky" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#ff99cc" />
                              <stop offset="100%" stopColor="#ffdbf0" />
                            </linearGradient>
                          </defs>
                          <rect width="320" height="280" fill="url(#udSky)" />
                          <rect y="185" width="320" height="95" fill="#7c96d8" />
                          {/* Palace silhouette */}
                          <rect x="112" y="128" width="178" height="62" fill="#fff" />
                          <path d="M132 128 a22 22 0 0 1 44 0 Z" fill="#fff" />
                          <path d="M222 128 a22 22 0 0 1 44 0 Z" fill="#fff" />
                          <path d="M174 112 a26 26 0 0 1 52 0 Z" fill="#fff" />
                          <rect x="150" y="156" width="14" height="34" rx="7" fill="#ffe6f4" />
                          <rect x="193" y="150" width="16" height="40" rx="8" fill="#ffe6f4" />
                          <rect x="238" y="156" width="14" height="34" rx="7" fill="#ffe6f4" />
                        </svg>
                      )}
                      {card.art === "hills" && (
                        <svg viewBox="0 0 320 280" preserveAspectRatio="xMidYMid slice" className="h-full w-full">
                          <defs>
                            <linearGradient id="rcSky" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#a8f0c8" />
                              <stop offset="100%" stopColor="#eafcf2" />
                            </linearGradient>
                          </defs>
                          <rect width="320" height="280" fill="url(#rcSky)" />
                          <path d="M0 164 Q 160 120 320 156 V280 H0 Z" fill="#68b658" />
                          {/* Road */}
                          <polygon points="10,280 185,152 215,152 170,280" fill="#b4bcd0" />
                          {/* Finish arch */}
                          {/\b(race|run|marathon)\b/i.test(card.title) && (
                            <>
                              <rect x="180" y="102" width="6" height="62" fill="#4f5c78" />
                              <rect x="272" y="102" width="6" height="62" fill="#4f5c78" />
                              <rect x="176" y="100" width="108" height="22" rx="4" fill="#0e9f6e" />
                              <text x="230" y="115" textAnchor="middle" fontSize="11" fontWeight="800" fill="#fff">
                                FINISH
                              </text>
                            </>
                          )}
                          <polygon points="36,158 36,118 58,125 36,133" fill="#e5486a" />
                          <line x1="36" y1="158" x2="36" y2="180" stroke="#3a435a" strokeWidth="2" />
                        </svg>
                      )}

                      {/* Top pills & stamp */}
                      <div className="absolute top-3.5 left-3.5 rounded-full bg-white/95 px-3 py-1 text-[11px] font-semibold text-[#0e1530] shadow-xs">
                        {card.location}
                      </div>
                      <div className="absolute top-3.5 right-3.5 flex h-12 w-10 flex-col items-center justify-center rounded-md border-2 border-dashed border-white bg-white/95 text-[#3451e8] shadow-sm rotate-3">
                        <Plane className="h-3.5 w-3.5" />
                        <span className="text-[10px] font-bold mt-0.5">{card.stamp}</span>
                      </div>

                      {/* Bottom overlay */}
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0e1530]/65 via-[#0e1530]/25 to-transparent p-4 text-white">
                        <div className="flex items-baseline gap-1.5">
                          <span className="dl-font-display text-[38px] leading-none">{card.days}</span>
                          <span className="text-[13px] opacity-90">days</span>
                        </div>
                        <div className="mt-1 flex items-end justify-between gap-2">
                          <span className="text-[15px] font-semibold">{card.title}</span>
                          <span className="text-[11.5px] opacity-85">{card.date}</span>
                        </div>
                      </div>
                    </div>

                    {/* Back Packing List */}
                    <div className="absolute inset-0 rounded-[22px] border border-[var(--dl-line)] bg-[var(--dl-surface)] p-5 backface-hidden rotate-y-180 flex flex-col justify-between shadow-md">
                      <div>
                        <div className="dl-eyebrow">PACKING LIST</div>
                        <h3 className="dl-font-display text-[26px] text-[var(--dl-ink)] mt-0.5">
                          {card.title}
                        </h3>
                        <div className="mt-3 space-y-2" onClick={(e) => e.stopPropagation()}>
                          {card.packing.map((item) => {
                            const on = !!state.packed[item.id];
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => togglePacked(item.id)}
                                className="flex w-full items-center gap-2.5 text-left cursor-pointer dl-row"
                              >
                                <span data-on={on} className="dl-check">
                                  {on && <Check className="h-3 w-3" strokeWidth={3} />}
                                </span>
                                <span
                                  className={`text-[13px] ${
                                    on
                                      ? "line-through text-[var(--dl-ink-3)]"
                                      : "text-[var(--dl-ink)]"
                                  }`}
                                >
                                  {item.text}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div className="text-[11px] text-[var(--dl-ink-3)]">Tap anywhere to flip back</div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* This week — 7 day columns with wave timelines */}
      {subTab === "week" && (
        <div className="space-y-4">
          <section className="dl-card p-5 md:p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--dl-primary-soft)] text-[var(--dl-primary)]">
                  <CalendarDays className="h-[18px] w-[18px]" />
                </span>
                <div>
                  <h2 className="dl-label">This week</h2>
                  <p className="text-[12px] text-[var(--dl-ink-2)]">
                    {weekPlanCount} {weekPlanCount === 1 ? "plan" : "plans"} · drag a chip to move it, or tap it to change it
                  </p>
                </div>
              </div>
              <form onSubmit={addWeekChip} className="flex items-center gap-2">
                <input
                  aria-label="New plan"
                  value={planInput}
                  onChange={(e) => setPlanInput(e.target.value)}
                  placeholder="Add a plan…"
                  className="dl-input h-9 w-[170px] text-[12.5px]"
                />
                <select
                  aria-label="Day"
                  value={planDate}
                  onChange={(e) => setPlanDay(e.target.value)}
                  className="dl-input h-9 w-[74px] text-[12.5px] cursor-pointer"
                >
                  {weekPlan.map((d) => (
                    <option key={d.key} value={d.key}>
                      {d.day}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  aria-label="Add plan"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white cursor-pointer"
                  style={{ background: "#8296ff" }}
                >
                  <Plus className="h-4 w-4" />
                </button>
              </form>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {weekPlan.map((col) => {
                const load = Math.min(1, col.items.length / FULL_DAY_PLANS);
                const isDrop = dropDay === col.key;
                return (
                  <div
                    key={col.key}
                    data-day={col.day}
                    onDragOver={(e) => {
                      if (!dragChipId) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      if (!isDrop) setDropDay(col.key);
                    }}
                    onDragLeave={(e) => {
                      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                      setDropDay((d) => (d === col.key ? null : d));
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const chip = weekPlan.flatMap((d) => d.items).find((c) => c.id === dragChipId);
                      if (chip && !col.items.includes(chip)) moveChip(chip.id, chip.t, col.key);
                      setDragChipId(null);
                      setDropDay(null);
                    }}
                    className={`min-w-0 min-h-[192px] rounded-[18px] p-2.5 flex flex-col gap-2 transition-[background-color,box-shadow] duration-150 ${
                      isDrop
                        ? "bg-[var(--dl-primary-soft)] ring-2 ring-[var(--dl-primary)] ring-offset-2 ring-offset-[var(--dl-surface)]"
                        : col.today
                        ? "bg-[var(--dl-primary-soft)]/35 ring-2 ring-inset ring-[var(--dl-primary)]"
                        : "bg-[var(--dl-surface-2)]"
                    }`}
                  >
                    <div className="flex h-6 items-center justify-between px-1">
                      <span
                        className={`text-[11.5px] font-semibold ${
                          col.today ? "text-[var(--dl-primary)]" : "text-[var(--dl-ink-3)]"
                        }`}
                      >
                        {col.day}
                      </span>
                      <span
                        className={`flex h-6 min-w-6 items-center justify-center rounded-full text-[11.5px] font-bold ${
                          col.today ? "bg-[var(--dl-primary)] text-white" : "text-[var(--dl-ink)]"
                        }`}
                      >
                        {col.num}
                      </span>
                    </div>

                    <div className="px-1">
                      <MiniRoad items={col.items} />
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--dl-raised)]">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${load * 100}%`,
                            background: load >= 0.75 ? "#f5a300" : "var(--dl-mint)",
                          }}
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      {col.items.map((item) => (
                        <div key={item.id}>
                        <div
                          draggable
                          title={item.t}
                          data-chip={item.id}
                          role="button"
                          tabIndex={0}
                          aria-label={`${item.t}, ${col.day}. Left and right arrow keys move it, Enter opens its options, Delete removes it`}
                          aria-expanded={movingChipId === item.id}
                          onClick={() => setMovingChipId(movingChipId === item.id ? null : item.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setMovingChipId(movingChipId === item.id ? null : item.id);
                              return;
                            }
                            if (e.key === "Delete" || e.key === "Backspace") {
                              e.preventDefault();
                              removeChip(item, col.key);
                              return;
                            }
                            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                            e.preventDefault();
                            const to = weekDates[weekDates.indexOf(col.key) + (e.key === "ArrowLeft" ? -1 : 1)];
                            if (!to) return;
                            refocusChip.current = { id: item.id, old: e.currentTarget };
                            moveChip(item.id, item.t, to);
                          }}
                          onDragStart={(e) => {
                            e.dataTransfer.effectAllowed = "move";
                            e.dataTransfer.setData("text/plain", item.t);
                            setDragChipId(item.id);
                          }}
                          onDragEnd={() => {
                            setDragChipId(null);
                            setDropDay(null);
                          }}
                          className={`flex items-center gap-1.5 rounded-xl border border-[var(--dl-line)] bg-[var(--dl-surface)] px-2 py-1.5 text-[11.5px] font-semibold text-[var(--dl-ink)] shadow-xs select-none transition-[opacity,border-color] cursor-grab active:cursor-grabbing hover:border-[var(--dl-primary)]/55 ${
                            dragChipId === item.id ? "opacity-40" : ""
                          }`}
                        >
                          <span
                            className="h-2 w-2 rounded-full shrink-0"
                            style={{ background: item.c }}
                          />
                          <span className="truncate">{item.t}</span>
                        </div>
                        {movingChipId === item.id && (
                          <div className="mt-1 space-y-1">
                            <input
                              aria-label={`Rename ${item.t}`}
                              defaultValue={item.t}
                              onBlur={(e) => renameChip(item, col.key, e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") e.currentTarget.blur();
                              }}
                              className="dl-input h-8 w-full text-[12px]"
                            />
                            <div className="flex items-center gap-1">
                              <select
                                aria-label={`Move ${item.t} to`}
                                value={col.key}
                                onChange={(e) => {
                                  setMovingChipId(null);
                                  refocusChip.current = { id: item.id, old: document.querySelector(`[data-chip="${CSS.escape(item.id)}"]`) };
                                  moveChip(item.id, item.t, e.target.value);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key !== "Escape") return;
                                  setMovingChipId(null);
                                  // The chip stays put, so focus it straight away
                                  document.querySelector<HTMLElement>(`[data-chip="${CSS.escape(item.id)}"]`)?.focus();
                                }}
                                className="dl-input h-8 min-w-0 flex-1 cursor-pointer text-[12px]"
                              >
                                {weekPlan.map((d) => (
                                  <option key={d.key} value={d.key}>
                                    {d.day} {d.num}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                aria-label={`Remove ${item.t}`}
                                title="Remove"
                                onClick={() => removeChip(item, col.key)}
                                className="shrink-0 cursor-pointer rounded-md p-1 text-[var(--dl-ink-3)] hover:text-[var(--dl-coral)]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <button
            type="button"
            onClick={() => setActiveView("calendar")}
            className="dl-btn-ghost inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[12.5px] font-semibold cursor-pointer"
          >
            Open this week in Calendar <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {subTab === "review" && (
        <section className="dl-card p-5 md:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--dl-soft-violet)] text-[var(--dl-tone-violet)]">
                <CheckSquare className="h-[18px] w-[18px]" />
              </span>
              <div>
                <h2 className="dl-label">Weekly reviews</h2>
                <p className="text-[12px] text-[var(--dl-ink-2)]">
                  {state.weeklyReviews[thisWeek]
                    ? `Week ${weekNumber(thisWeek)} is reviewed`
                    : `Week ${weekNumber(thisWeek)} isn't reviewed yet · takes about 3 minutes`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setReviewOpen(true)}
              className="dl-btn-primary inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-[12.5px] font-semibold cursor-pointer shadow-sm"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {state.weeklyReviews[thisWeek] ? "Edit review" : "Start review"}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {savedReviews.map(({ start, review, metrics }) => (
              <article key={start} className="min-w-0 rounded-[18px] border border-[var(--dl-line)] bg-[var(--dl-surface)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[13.5px] font-semibold text-[var(--dl-ink)]">
                    Week {weekNumber(start)} · {formatDayMonth(start)}
                  </h3>
                  <span className="rounded-full bg-[var(--dl-soft-sky)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--dl-tone-sky)]">
                    Saved
                  </span>
                </div>
                {metrics.length > 0 && (
                  <dl className="mt-3 grid grid-cols-3 gap-2">
                    {metrics.map((m) => (
                      <div key={m.label} className="flex flex-col-reverse rounded-xl bg-[var(--dl-surface-2)] px-3 py-2">
                        <dt className="text-[10.5px] text-[var(--dl-ink-3)]">{m.label}</dt>
                        <dd className="dl-font-display text-[21px] leading-tight text-[var(--dl-ink)]">{m.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                <p className="mt-3 text-[13px] text-[var(--dl-ink)]">
                  {review.highlight ? <>&ldquo;{review.highlight}&rdquo;</> : "No highlight written."}
                </p>
                {review.nextFocus && (
                  <p className="mt-1.5 truncate text-[11.5px] text-[var(--dl-ink-3)]">Next: {review.nextFocus}</p>
                )}
              </article>
            ))}
            {savedReviews.length === 0 && (
            <article className="min-w-0 rounded-[18px] border border-[var(--dl-line)] bg-[var(--dl-surface)] p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[13.5px] font-semibold text-[var(--dl-ink)]">Week 50 · 7 Dec</h3>
                <span className="rounded-full bg-[var(--dl-soft-sky)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--dl-tone-sky)]">
                  Steady
                </span>
              </div>
              <dl className="mt-3 grid grid-cols-3 gap-2">
                {[
                  { label: "Tasks", value: "18/22" },
                  { label: "Focus", value: "19.5h" },
                  { label: "Habits", value: "71%" },
                ].map((m) => (
                  <div
                    key={m.label}
                    className="flex flex-col-reverse rounded-xl bg-[var(--dl-surface-2)] px-3 py-2"
                  >
                    <dt className="text-[10.5px] text-[var(--dl-ink-3)]">{m.label}</dt>
                    <dd className="dl-font-display text-[21px] leading-tight text-[var(--dl-ink)]">
                      {m.value}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-[13px] text-[var(--dl-ink)]">
                &ldquo;Ran 14k without stopping. Chapter 2 is done.&rdquo;
              </p>
              <p className="mt-1.5 truncate text-[11.5px] text-[var(--dl-ink-3)]">
                Three: Pitch deck draft · Long run 16k · Book dentist for January
              </p>
            </article>
            )}
          </div>
        </section>
      )}

      <WeeklyReviewModal open={reviewOpen} onClose={() => setReviewOpen(false)} />
      <GoalDetailDrawer goal={drawerGoal} onClose={() => setDrawerGoal(null)} />
    </div>
  );
}
