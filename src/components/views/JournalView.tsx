"use client";

import { scrollBehavior } from "@/components/shared/announce";
import React, { useEffect, useImperativeHandle, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ChartLine,
  ChevronLeft,
  ChevronRight,
  Flame,
  Grid3x3,
  Heart,
  PenLine,
  Pencil,
  Search,
  Sprout,
} from "lucide-react";
import { demoDay } from "@/lib/day";
import { readTags } from "@/lib/items";
import { usePlanner } from "@/lib/store";
import { userKey } from "@/lib/cloud/copy";
import { STORAGE_KEY } from "@/lib/persist";
import { addDays, daysInMonth, diffDays, formatDayMonth, fromKey, isDateKey, toKey, weekdayIndex } from "@/lib/dates";
import { useFollowToday } from "./useFollowToday";
import type { JournalEntry } from "@/lib/types";
import { triggerBurst } from "@/components/shared/ConfettiBurst";
import { DeleteButton } from "@/components/shared/DeleteButton";
import { SceneBanner } from "@/components/scene/SceneBanner";
import { JournalMotif } from "@/components/scene/motifs/journal";
import { CARD, CardHead, CountUp, StatTile, ViewRoot } from "@/components/shared/Drawers";

type Mood = JournalEntry["mood"];

/** Moods from worst to best; a day's level is its position here plus one. */
const MOODS: { name: Mood; color: string; soft: string }[] = [
  { name: "Rough", color: "#e5486a", soft: "var(--dl-soft-coral)" },
  { name: "Low", color: "#ff8a65", soft: "color-mix(in srgb, #ff8a65 16%, var(--dl-surface))" },
  { name: "Okay", color: "#ffc53d", soft: "var(--dl-soft-sun)" },
  { name: "Good", color: "#1d8fe1", soft: "var(--dl-soft-sky)" },
  { name: "Great", color: "#0e9f6e", soft: "var(--dl-soft-green)" },
];
const moodOf = (level: number) => (level ? MOODS[level - 1] : undefined);
const moodNamed = (name: Mood) => MOODS.find((m) => m.name === name) ?? MOODS[2];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** Demo moods, by month and day, for the days before the demo was made. One digit a day: 0 not logged, 1 rough to 5 great. */
const YEAR = [
  "2455122120513424432323443221433",
  "3320444522245333223334255442",
  "0255223432403054430422454455255",
  "232335023253552042023035254254",
  "4353353455542034535253342352534",
  "344444525332533523435345235055",
  "4424334435553032434424325343234",
  "0444430503222355324234324334251",
  "053354524444524433222041453224",
  "1452032332334433242231101133123",
  "230342222344332402225442433523",
  "3433554422443343454345244534455",
];

const longDate = (d: Date) =>
  d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
const pad = (n: number) => String(n).padStart(2, "0");

/* Mood chart geometry */
const DAYS = 30;
const chartX = (i: number) => 8 + (i * 584) / (DAYS - 1);
const chartY = (level: number) => 164 - (level - 1) * 37.5;
const smooth = (pts: { x: number; y: number }[]) =>
  pts.reduce((path, p, i) => {
    if (i === 0) return `M${p.x} ${p.y}`;
    const before = pts[Math.max(0, i - 2)];
    const last = pts[i - 1];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const n = (v: number) => v.toFixed(2);
    return `${path} C${n(last.x + (p.x - before.x) / 6)} ${n(last.y + (p.y - before.y) / 6)}, ${n(p.x - (next.x - last.x) / 6)} ${n(p.y - (next.y - last.y) / 6)}, ${n(p.x)} ${n(p.y)}`;
  }, "");

const PROMPTS = ["Something that made you smile…", "Someone you're glad for…", "A small win…"];

/* ---------- Half-written text ---------- */
interface EntryDraft {
  title: string;
  body: string;
  tagText: string;
  mood: Mood;
}
/** `day` is the one the list was begun on. */
interface GoodDraft {
  day: string;
  items: string[];
  /** The kept list it was begun over. */
  over?: string;
}
interface DraftKind<T> {
  name: string;
  ok: (value: Partial<T> | null) => boolean;
  text: (draft: T) => string;
}
const isText = (v: unknown) => typeof v === "string";
const EMPTY_ENTRY: EntryDraft = { title: "", body: "", tagText: "", mood: "Good" };
const ENTRY: DraftKind<EntryDraft> = {
  name: "entry",
  ok: (v) => [v?.title, v?.body, v?.tagText].every(isText) && MOODS.some((m) => m.name === v?.mood),
  text: (d) => d.title + d.body + d.tagText,
};
const GOOD: DraftKind<GoodDraft> = {
  name: "good",
  ok: (v) => isDateKey(v?.day) && Array.isArray(v?.items) && v.items.every(isText),
  text: (d) => d.items.join(""),
};

/** Named after the owner's planner, so signing out removes it with the rest. */
export const draftKey = (owner: string, name: string) =>
  `${owner === "guest" ? STORAGE_KEY : userKey(owner)}_draft_${name}`;

/** Typed lines added to those already kept today, which may have come from another device meanwhile. */
export function addLines(kept: string[], typed: string[]): string[] {
  const lines = [0, 1, 2].map((i) => (kept[i] ?? "").trim());
  typed.forEach((raw, i) => {
    const line = raw.trim();
    if (!line || lines.includes(line)) return;
    const free = lines[i] ? lines.indexOf("") : i;
    lines[free < 0 ? i : free] = line;
  });
  return lines;
}

/** Text kept on this device while it is typed: leaving the page, a reload or midnight costs nothing. */
function useDraft<T>(owner: string, { name, ok, text }: DraftKind<T>) {
  const key = draftKey(owner, name);
  const [draft, setDraft] = useState<T | null>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "null");
      return ok(saved) ? saved : null;
    } catch {
      return null;
    }
  });
  const keep = (next: T | null) => {
    setDraft(next);
    try {
      if (next && text(next).trim()) localStorage.setItem(key, JSON.stringify(next));
      else localStorage.removeItem(key);
    } catch {
      // storage is full or blocked: the text is still on screen
    }
  };
  return [draft, keep] as const;
}

/** How far back the days go: to 1 January of the first year with a day kept, and at least over the mood chart. */
export const firstDayOffset = (todayKey: string, days: Record<string, unknown>) => {
  const first = Object.keys(days).reduce((a, b) => (b < a ? b : a), todayKey);
  return Math.min(1 - DAYS, diffDays(todayKey, `${first.slice(0, 4)}-01-01`));
};

export function JournalView() {
  const { state, owner, demo, saveGratitude, addJournalEntry, deleteJournalEntry, plantGardenSeed, setEditing: openForm, todayKey } = usePlanner();
  /** Day shown in "Three good things". */
  const [shownKey, setShownKey] = useFollowToday(todayKey);
  const goodThingsRef = useRef<HTMLDivElement>(null);
  /** Opens the entry form, from the banner. */
  const startEntry = useRef<() => void>(null);
  const year = todayKey.slice(0, 4);
  const firstOffset = firstDayOffset(todayKey, state.days);
  const offset = Math.min(0, diffDays(todayKey, shownKey));

  /** The day the demo was made: only the demo itself shows the moods that came with it. */
  const made = demo ? demoDay(state) : null;

  /** 0 not logged, 1 rough to 5 great. Records win over the demo pixels. */
  const levelAt = (key: string) => {
    if (key > todayKey) return 0;
    if (key === todayKey) return state.todayMood === null ? 0 : state.todayMood + 1;
    const mood = state.days[key]?.mood ?? null;
    if (mood !== null) return mood + 1;
    // The demo's seeded past has no moods of its own, so these stand in
    if (!made || key >= made) return 0;
    const [, month, day] = key.split("-").map(Number);
    return Number(YEAR[month - 1][day - 1] ?? 0);
  };

  /** The first good thing written that day. */
  const goodAt = (key: string) =>
    (key === todayKey ? state.gratitude : state.days[key]?.gratitude)?.find((s) => s.trim());

  const show = (next: number) =>
    setShownKey(addDays(todayKey, Math.max(firstOffset, Math.min(0, next))));

  const openDay = (next: number) => {
    show(next);
    goodThingsRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: "nearest" });
  };

  const todaysEntry = state.journalEntries.find((e) => e.dateKey === todayKey);
  const bannerLine = todaysEntry
    ? `Today's entry: ${todaysEntry.title}`
    : state.gratitude.some((s) => s.trim())
      ? "Today's good things are kept. A few lines can join them."
      : state.gratitudeStreak > 0
        ? "Three good things today keep the streak going."
        : "Nothing written yet today.";

  return (
    <ViewRoot>
      <SceneBanner
        title="Notes to future you"
        line={<span className="line-clamp-3">{bannerLine}</span>}
        motif={JournalMotif}
        control={
          <>
            <button type="button" onClick={() => startEntry.current?.()} className="dl-scene-glass">
              <PenLine className="h-4 w-4" />
              New entry
            </button>
            <span className="dl-scene-glass">
              <Flame className="h-4 w-4" />
              <span>
                <CountUp value={state.gratitudeStreak} /> day gratitude streak
              </span>
            </span>
          </>
        }
      />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div ref={goodThingsRef} className="min-w-0 scroll-mt-4">
          <GoodThings
            key={owner}
            owner={owner}
            todayKey={todayKey}
            offset={offset}
            firstOffset={firstOffset}
            level={levelAt(addDays(todayKey, offset))}
            saved={offset === 0 ? state.gratitude : state.days[addDays(todayKey, offset)]?.gratitude ?? []}
            onDay={show}
            onSave={saveGratitude}
          />
        </div>
        <MoodChart todayKey={todayKey} levelAt={levelAt} onOpen={openDay} />
      </div>

      <Entries key={owner} startRef={startEntry} owner={owner} entries={state.journalEntries} onAdd={addJournalEntry} onDelete={deleteJournalEntry} onEdit={(id) => openForm({ kind: "entry", id })} />
      <YearInPixels
        key={year}
        todayKey={todayKey}
        firstYear={Number(addDays(todayKey, firstOffset).slice(0, 4))}
        levelAt={levelAt}
        goodAt={goodAt}
        onOpen={openDay}
      />
      <FocusGarden
        flowers={state.gardenFlowers}
        todayIdx={weekdayIndex(todayKey)}
        onPlant={plantGardenSeed}
      />
    </ViewRoot>
  );
}

/* ---------- Three good things ---------- */
function GoodThings({
  owner,
  todayKey,
  offset,
  firstOffset,
  level,
  saved,
  onDay,
  onSave,
}: {
  owner: string;
  offset: number;
  todayKey: string;
  firstOffset: number;
  level: number;
  saved: string[];
  onDay: (offset: number) => void;
  onSave: (items: string[]) => void;
}) {
  /** Text being typed and not kept yet. */
  const [typed, setDraft] = useDraft(owner, GOOD);
  /** The day whose kept list is open for changes. */
  const [editing, setEditing] = useState("");
  const [direction, setDirection] = useState(1);
  const today = offset === 0;
  const kept = saved.filter((s) => s.trim());
  // A full list kept on another device meanwhile has no room for it, so that list is shown
  const draft = typed && (kept.length < 3 || typed.over === saved.join("\n")) ? typed : null;
  const writing = draft !== null || editing === todayKey || kept.length === 0;
  const values = draft?.items ?? (editing === todayKey ? [0, 1, 2].map((i) => saved[i] ?? "") : ["", "", ""]);
  const filled = values.some((v) => v.trim());
  /** The earlier day a list was begun on, when it was never kept. */
  const begun = draft && filled && draft.day !== todayKey ? draft.day : null;
  const mood = moodOf(level);

  const close = () => {
    setDraft(null);
    setEditing("");
  };

  const go = (next: number) => {
    setDirection(next > offset ? 1 : -1);
    onDay(next);
  };

  return (
    <div className={CARD}>
      <CardHead
        icon={Heart}
        tone="coral"
        title="Three good things"
        sub="A small daily habit"
        right={
          <div className="flex items-center gap-0.5 sm:gap-1">
            <button
              type="button"
              aria-label="Previous day"
              disabled={offset <= firstOffset}
              onClick={() => go(offset - 1)}
              className="dl-btn dl-btn-ghost h-8 w-8 px-0"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={today}
              onClick={() => go(0)}
              className="dl-btn dl-btn-ghost dl-btn-sm h-8 !rounded-full max-sm:!px-2"
            >
              Today
            </button>
            <button
              type="button"
              aria-label="Next day"
              disabled={today}
              onClick={() => go(offset + 1)}
              className="dl-btn dl-btn-ghost h-8 w-8 px-0"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        }
      />
      <div className="relative flex-1 overflow-hidden">
        <AnimatePresence initial={false} mode="popLayout" custom={direction}>
          <motion.div
            key={offset}
            custom={direction}
            variants={{
              from: (d: number) => ({ x: d * 60, opacity: 0, rotate: d * 1.5 }),
              here: { x: 0, opacity: 1, rotate: 0 },
              to: (d: number) => ({ x: d * -60, opacity: 0, rotate: d * -1.5 }),
            }}
            initial="from"
            animate="here"
            exit="to"
            transition={{ type: "spring", stiffness: 300, damping: 30 }}
            className="relative rounded-[20px] border bg-[var(--dl-surface)] px-4 pt-3 pb-4 shadow-[0_10px_30px_-24px_rgba(14,21,48,0.5)]"
            style={{ borderColor: "var(--dl-line)" }}
          >
            <span className="dl-paper-margin" />
            <div className="flex items-center justify-between gap-2 pl-8">
              <p className="dl-display text-[22px] leading-tight">{today ? "Today" : longDate(fromKey(addDays(todayKey, offset)))}</p>
              {mood && (
                <span className="dl-chip" style={{ background: mood.soft, color: mood.color }}>
                  {mood.name}
                </span>
              )}
            </div>
            {today && (
              <p className="pl-8 text-[12px] text-[var(--dl-ink-3)]">
                {longDate(fromKey(todayKey))}
                {begun && ` · begun ${formatDayMonth(begun)}, not kept yet`}
              </p>
            )}

            {!today && kept.length > 0 ? (
              <div className="dl-paper mt-2 min-h-[128px] pl-8">
                {kept.map((text, i) => (
                  <p key={i} className="flex h-10 items-center gap-2 text-[15px]">
                    <span className="dl-display w-4 text-[18px] text-[var(--dl-coral)]">{i + 1}</span>
                    <span className="min-w-0 truncate">{text}</span>
                  </p>
                ))}
              </div>
            ) : !today ? (
              <div className="dl-paper mt-2 flex h-[128px] items-center pl-8 text-[14px] text-[var(--dl-ink-3)]">
                Nothing written this day. That&apos;s allowed.
              </div>
            ) : writing ? (
              <form
                className="dl-paper mt-2 pl-8"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!filled) return;
                  triggerBurst(e.currentTarget.querySelector<HTMLElement>("button[type=submit]"), "Kept", 740);
                  // Only in the opened list is an emptied line meant to go
                  onSave(editing === todayKey ? values.map((v) => v.trim()) : addLines(saved, values));
                  close();
                }}
              >
                {PROMPTS.map((prompt, i) => (
                  <div key={prompt} className="flex h-10 items-center gap-2">
                    <span className="dl-display w-4 text-[18px] text-[var(--dl-coral)]">{i + 1}</span>
                    <input
                      className="h-9 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-[var(--dl-ink-3)]"
                      placeholder={prompt}
                      aria-label={`Good thing ${i + 1}`}
                      value={values[i] ?? ""}
                      onChange={(e) => {
                        const next = [...values];
                        next[i] = e.target.value;
                        setDraft({ day: draft?.day ?? todayKey, items: next, over: saved.join("\n") });
                      }}
                    />
                  </div>
                ))}
                <div className="mt-3 flex justify-end gap-2">
                  {(kept.length > 0 || begun) && (
                    <button type="button" onClick={close} className="dl-btn dl-btn-ghost">
                      {kept.length > 0 ? "Cancel" : "Clear"}
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={!filled}
                    className="dl-btn dl-btn-primary"
                    style={{ background: "var(--dl-coral)", color: "var(--dl-on-tone)" }}
                  >
                    <Heart className="h-4 w-4" />
                    Keep these
                  </button>
                </div>
              </form>
            ) : (
              <div className="dl-paper mt-2 pl-8">
                {kept.map((text, i) => (
                  <p key={i} className="flex h-10 items-center gap-2 text-[15px]">
                    <span className="dl-display w-4 text-[18px] text-[var(--dl-coral)]">{i + 1}</span>
                    <span className="min-w-0 truncate">
                      <span className="sr-only">{text}</span>
                      {[...text].map((letter, k) => (
                        <motion.span
                          key={k}
                          aria-hidden="true"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          transition={{ duration: 0.12, delay: i * 0.25 + k * 0.025 }}
                        >
                          {letter}
                        </motion.span>
                      ))}
                    </span>
                  </p>
                ))}
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setEditing(todayKey)}
                    className="dl-btn dl-btn-ghost dl-btn-sm"
                  >
                    <PenLine className="h-3.5 w-3.5" />
                    Edit
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ---------- Mood, last 30 days ---------- */
function DayTip({
  date,
  level,
  left,
  top,
  good,
  above = false,
}: {
  date: Date;
  level: number;
  left: number;
  top: number | string;
  good?: string;
  /** Sits above `top`, and names the mood beside its colour. */
  above?: boolean;
}) {
  const mood = moodOf(level);
  // Hang to the left of the pointer once past the middle, so it stays on the card.
  // Above a square it can be wider than half a phone, so it shifts by as much of
  // itself as the square is along the row: neither edge can then leave the card.
  const shift = above ? `-${left}%` : left > 55 ? "-100%" : "0%";
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.12 }}
      className="pointer-events-none absolute z-20 rounded-xl bg-[var(--dl-solid)] px-3 py-2 text-[12px] whitespace-nowrap text-white shadow-lg"
      style={{ left: `${left}%`, top, x: shift, y: above ? "-100%" : "0%" }}
    >
      <p className="font-semibold">{longDate(date)}</p>
      {above && mood ? (
        <p className="flex items-center gap-1.5 text-white/75">
          <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: mood.color }} />
          {mood.name}
        </p>
      ) : (
        <p className="text-white/75">{mood ? `Felt ${mood.name.toLowerCase()}` : "Not logged"}</p>
      )}
      {good && <p className="max-w-[220px] truncate">“{good}”</p>}
    </motion.div>
  );
}

function MoodChart({
  todayKey,
  levelAt,
  onOpen,
}: {
  todayKey: string;
  levelAt: (key: string) => number;
  onOpen: (offset: number) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const days = Array.from({ length: DAYS }).map((_, i) => {
    const key = addDays(todayKey, i - (DAYS - 1));
    return { i, date: fromKey(key), level: levelAt(key) };
  });
  const logged = days.filter((d) => d.level > 0);
  const average = logged.reduce((s, d) => s + d.level, 0) / Math.max(1, logged.length);
  const line = smooth(logged.map((d) => ({ x: chartX(d.i), y: chartY(d.level) })));
  const active = days.find((d) => d.i === hover && d.level > 0);
  const last = logged[logged.length - 1];

  const dayUnder = (e: React.MouseEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * 600;
    return Math.max(0, Math.min(DAYS - 1, Math.round(((x - 8) / 584) * (DAYS - 1))));
  };

  return (
    <div className={CARD}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <CardHead
          className="mb-5 min-w-0 flex-1"
          icon={ChartLine}
          tone="sky"
          title="Mood, last 30 days"
          sub="Tap a day to open it"
        />
        <div className="grid shrink-0 grid-cols-2 gap-2 sm:w-[220px]">
          <StatTile tone="sky" label="Average" value={logged.length ? <CountUp value={average} format={(n) => n.toFixed(1)} /> : "–"} />
          <StatTile tone="green" label="Good days" value={<CountUp value={logged.filter((d) => d.level >= 4).length} />} />
        </div>
      </div>
      <div className="relative mt-5">
        <svg
          viewBox="0 0 600 190"
          preserveAspectRatio="none"
          role="img"
          aria-label={`Mood over the last 30 days, ${last ? `average ${average.toFixed(1)} of 5` : "nothing logged yet"}`}
          className="block h-[190px] w-full cursor-crosshair touch-pan-y"
          onMouseMove={(e) => setHover(dayUnder(e))}
          onMouseLeave={() => setHover(null)}
          onClick={(e) => onOpen(dayUnder(e) - (DAYS - 1))}
        >
          <defs>
            <linearGradient id="jr-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--dl-primary)" stopOpacity="0.28" />
              <stop offset="100%" stopColor="var(--dl-primary)" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="jr-line" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="var(--dl-primary)" />
              <stop offset="60%" stopColor="#7c5cff" />
              <stop offset="100%" stopColor="#c55cf5" />
            </linearGradient>
          </defs>
          {[1, 2, 3, 4, 5].map((l) => (
            <line
              key={l}
              x1="8"
              x2="592"
              y1={chartY(l)}
              y2={chartY(l)}
              stroke="var(--dl-track)"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {last && (
            <motion.path
              d={`${line} L${chartX(last.i)} 164 L${chartX(logged[0].i)} 164 Z`}
              fill="url(#jr-area)"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.7, duration: 0.6 }}
            />
          )}
          <motion.path
            d={line}
            fill="none"
            stroke="url(#jr-line)"
            strokeWidth="3"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1.3, ease: [0.22, 1, 0.36, 1] }}
          />
          {active && (
            <line
              x1={chartX(active.i)}
              x2={chartX(active.i)}
              y1={chartY(active.level)}
              y2="164"
              stroke="var(--dl-ink-3)"
              strokeDasharray="4 4"
              opacity="0.6"
              vectorEffect="non-scaling-stroke"
            />
          )}
          {[0, 7, 14, 21, 29].map((i) => (
            <text
              key={i}
              x={chartX(i)}
              y="184"
              fontSize="11"
              fill="var(--dl-ink-3)"
              textAnchor={i === 0 ? "start" : i === 29 ? "end" : "middle"}
            >
              {i === 29 ? "Today" : `${days[i].date.getDate()} ${MONTHS[days[i].date.getMonth()]}`}
            </text>
          ))}
        </svg>
        {logged.map((d) => {
          const on = active?.i === d.i;
          return (
            <span
              key={d.i}
              className="pointer-events-none absolute rounded-full border-2 border-white transition-transform duration-200"
              style={{
                left: `${(chartX(d.i) / 600) * 100}%`,
                top: chartY(d.level),
                width: 10,
                height: 10,
                marginLeft: -5,
                marginTop: -5,
                background: moodOf(d.level)?.color,
                transform: `scale(${on ? 1.5 : 0.85})`,
                boxShadow: on ? `0 0 0 6px color-mix(in srgb, ${moodOf(d.level)?.color} 13%, transparent)` : undefined,
                zIndex: on ? 1 : undefined,
              }}
            />
          );
        })}
        {active && <DayTip date={active.date} level={active.level} left={(chartX(active.i) / 600) * 100} top={0} />}
      </div>
    </div>
  );
}

/* ---------- Entries ---------- */
function Entries({
  startRef,
  owner,
  entries,
  onAdd,
  onDelete,
  onEdit,
}: {
  owner: string;
  entries: JournalEntry[];
  onAdd: (title: string, body: string, mood: Mood, tags: string[]) => void;
  onDelete: (id: string) => void;
  onEdit: (id: string) => void;
  startRef: React.Ref<() => void>;
}) {
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useDraft(owner, ENTRY);
  const { title, body, tagText, mood } = draft ?? EMPTY_ENTRY;
  const write = (part: Partial<EntryDraft>) => setDraft({ ...(draft ?? EMPTY_ENTRY), ...part });
  // A half-written entry is on show again
  const [open, setOpen] = useState(draft !== null);
  /** The entry whose whole text is on show. */
  const [readId, setReadId] = useState<string | null>(null);
  const pressed = useRef(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // Not when the page opens with it: that would bring up a phone's keyboard
    if (open && pressed.current) titleRef.current?.focus({ preventScroll: true });
  }, [open]);

  useImperativeHandle(startRef, () => () => {
    pressed.current = true;
    if (open) titleRef.current?.focus({ preventScroll: true });
    else setOpen(true);
    toggleRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
  });

  const tags = [...new Set(entries.flatMap((e) => e.tags))];
  const q = query.trim().toLowerCase();
  const shown = entries.filter((e) => {
    if (!q) return true;
    if (e.tags.some((t) => t.toLowerCase().includes(q.replace(/^#/, "")))) return true;
    return !q.startsWith("#") && `${e.title} ${e.body}`.toLowerCase().includes(q);
  });

  const save = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!title.trim() && !body.trim()) {
      titleRef.current?.focus();
      return;
    }
    triggerBurst(e.currentTarget.querySelector<HTMLElement>("button[type=submit]"), "Saved", 760);
    onAdd(
      title,
      body,
      mood,
      readTags(tagText)
    );
    setDraft(null);
    setQuery("");
    setOpen(false);
    toggleRef.current?.focus({ preventScroll: true });
  };

  /** The first button of every other card. By id: a deleted card is still there while it fades out. */
  const otherCards = (id: string) =>
    shown.flatMap((e) => {
      const first = e.id !== id && document.querySelector<HTMLElement>(`[data-entry="${CSS.escape(e.id)}"] button`);
      return first ? [first] : [];
    });

  return (
    <div className={CARD}>
      <CardHead
        icon={PenLine}
        tone="pink"
        title="Entries"
        sub={`${entries.length} ${entries.length === 1 ? "entry" : "entries"} · search by word or #tag`}
        right={
          <button
            type="button"
            ref={toggleRef}
            aria-expanded={open}
            onClick={() => {
              pressed.current = true;
              setOpen((o) => !o);
            }}
            className="dl-btn dl-btn-primary dl-btn-sm scroll-mt-24"
          >
            <PenLine className="h-3.5 w-3.5" />
            {open ? "Close" : "Write"}
          </button>
        }
      />
      <AnimatePresence initial={false}>
        {open && (
          <motion.form
            onSubmit={save}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 34 }}
            className="overflow-hidden"
          >
            <div
              className="mb-4 space-y-2 rounded-2xl border p-3"
              style={{ borderColor: "var(--dl-line)", background: "var(--dl-surface-2)" }}
            >
              <input
                ref={titleRef}
                className="dl-input"
                placeholder="Title"
                aria-label="Entry title"
                value={title}
                enterKeyHint="next"
                onChange={(e) => write({ title: e.target.value })}
                onKeyDown={(e) => {
                  // On to the text: saving here would file a title with nothing under it
                  if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  bodyRef.current?.focus();
                }}
              />
              <textarea
                ref={bodyRef}
                className="dl-input"
                rows={3}
                placeholder="What happened, what you felt…"
                aria-label="Entry text"
                value={body}
                onChange={(e) => write({ body: e.target.value })}
              />
              <div className="flex flex-wrap items-center gap-1.5">
                {MOODS.map((m) => (
                  <button
                    key={m.name}
                    type="button"
                    aria-pressed={mood === m.name}
                    onClick={() => write({ mood: m.name })}
                    className="dl-chip h-7 cursor-pointer px-2.5"
                    style={mood === m.name ? { background: m.color, color: "#fff" } : { background: m.soft, color: m.color }}
                  >
                    {m.name}
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  className="dl-input h-9 text-[13px]"
                  placeholder="Tags, comma separated"
                  aria-label="Tags"
                  value={tagText}
                  onChange={(e) => write({ tagText: e.target.value })}
                />
                <button type="submit" className="dl-btn dl-btn-primary h-9">
                  Save
                </button>
              </div>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative md:w-[280px] md:shrink-0">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--dl-ink-3)]" />
          <input
            className="dl-input h-9 pl-9 text-[13.5px]"
            placeholder="Search entries or #tags"
            aria-label="Search entries"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {tags.map((t) => {
            const on = q === `#${t}`;
            return (
              <button
                key={t}
                type="button"
                aria-pressed={on}
                onClick={() => setQuery(on ? "" : `#${t}`)}
                className="dl-chip dl-chip-grey cursor-pointer"
                style={on ? { background: "var(--dl-fill)", color: "var(--dl-on-fill)" } : undefined}
              >
                #{t}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2">
        <AnimatePresence initial={false} mode="popLayout">
          {shown.map((entry, i) => {
            const m = moodNamed(entry.mood);
            const whole = entry.id === readId;
            return (
              <motion.article
                layout="position"
                key={entry.id}
                data-entry={entry.id}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ type: "spring", stiffness: 320, damping: 30 }}
                className={`group relative flex gap-3 overflow-hidden rounded-2xl border bg-[var(--dl-surface)] p-4 transition-[translate,box-shadow] duration-300 hover:-translate-y-0.5 motion-reduce:hover:translate-y-0 hover:shadow-[0_14px_30px_-22px_rgba(14,21,48,0.45)] ${
                  i === 0 && shown.length % 2 ? "md:col-span-2" : ""
                }`}
                style={{ borderColor: "var(--dl-line)" }}
              >
                <span className="w-1.5 shrink-0 rounded-full" style={{ background: m.color }} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    {entry.body ? (
                      <button
                        type="button"
                        aria-expanded={whole}
                        onClick={() => setReadId(whole ? null : entry.id)}
                        // Closed, the whole card opens it; open, the text can be selected
                        className={`dl-display min-w-0 cursor-pointer text-left text-[19px] leading-tight ${
                          whole ? "" : "after:absolute after:inset-0 after:content-['']"
                        }`}
                      >
                        {entry.title}
                      </button>
                    ) : (
                      <p className="dl-display text-[19px] leading-tight">{entry.title}</p>
                    )}
                    <span className="shrink-0 text-[11.5px] font-semibold text-[var(--dl-ink-3)]">{entry.dateKey ? formatDayMonth(entry.dateKey) : entry.date}</span>
                  </div>
                  {entry.body && <EntryText body={entry.body} whole={whole} />}
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="text-[12px] font-semibold" style={{ color: m.color }}>
                      {entry.mood}
                    </span>
                    {entry.tags.map((t) => (
                      <span key={t} className="text-[12px] text-[var(--dl-ink-3)]">
                        #{t}
                      </span>
                    ))}
                    {/* An entry without text has nothing to open */}
                    {/* Above the card's own press area; on a closed card they wait for the pointer or the keyboard */}
                    <span
                      className={`relative z-[1] -my-1 ml-auto flex items-center gap-1.5 transition-opacity duration-200 ${
                        whole || !entry.body
                          ? ""
                          : "opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100"
                      }`}
                    >
                      <button
                        type="button"
                        aria-label={`Edit: ${entry.title}`}
                        title="Edit"
                        onClick={() => onEdit(entry.id)}
                        className="cursor-pointer rounded-md p-1 text-[var(--dl-ink-3)] hover:text-[var(--dl-primary)]"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <DeleteButton
                        name={entry.title}
                        others={() => otherCards(entry.id)}
                        last={() => toggleRef.current}
                        onDelete={() => onDelete(entry.id)}
                      />
                    </span>
                  </div>
                </div>
              </motion.article>
            );
          })}
        </AnimatePresence>
        {shown.length === 0 && (
          <p className="py-8 text-center text-[13.5px] text-[var(--dl-ink-3)] md:col-span-2">
            {q ? `Nothing matches “${query.trim()}”. Try another word or tag.` : "No entries yet. Write your first one."}
          </p>
        )}
      </div>
    </div>
  );
}

/** An entry's text, two lines of it until its card is opened. */
function EntryText({ body, whole }: { body: string; whole: boolean }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [cut, setCut] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || whole) return;
    const check = () => setCut(el.scrollHeight > el.clientHeight + 1);
    check();
    const watch = new ResizeObserver(check);
    watch.observe(el);
    return () => watch.disconnect();
  }, [body, whole]);

  return (
    <>
      <p
        ref={ref}
        className={`mt-1 text-[13px] leading-snug text-[var(--dl-ink-2)] ${
          whole ? "break-words whitespace-pre-wrap" : "line-clamp-2"
        }`}
      >
        {body}
      </p>
      {/* Only a cue: the card's title button already opens it */}
      {cut && !whole && (
        <span aria-hidden="true" className="mt-1 inline-block text-[12.5px] font-semibold underline underline-offset-4">
          Read all
        </span>
      )}
    </>
  );
}

/* ---------- 2026 in pixels ---------- */
function YearInPixels({
  todayKey,
  firstYear,
  levelAt,
  goodAt,
  onOpen,
}: {
  todayKey: string;
  firstYear: number;
  levelAt: (key: string) => number;
  goodAt: (key: string) => string | undefined;
  onOpen: (offset: number) => void;
}) {
  const [shown, setShown] = useState(false);
  const [tip, setTip] = useState<{ month: number; day: number; left: number; top: number } | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  /** The one square Tab lands on; the arrow keys move it (left/right a day, up/down a month). */
  const [picked, setStop] = useState<{ month: number; day: number } | null>(null);
  const thisYear = Number(todayKey.slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const last = year === thisYear ? fromKey(todayKey) : new Date(year, 11, 31);
  const stop = picked ?? { month: last.getMonth(), day: last.getDate() };
  const turn = (step: -1 | 1) => {
    setYear(year + step);
    setStop(null);
  };
  const keyOf = (month: number, day: number) => toKey(new Date(year, month, day));
  const offsetOf = (month: number, day: number) => diffDays(todayKey, keyOf(month, day));
  const rows = MONTHS.map((_, month) =>
    Array.from({ length: daysInMonth(`${year}-${pad(month + 1)}-01`) }, (_, i) => i + 1)
  );
  const moveStop = (e: React.KeyboardEvent) => {
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (!step) return;
    e.preventDefault();
    gridRef.current
      ?.querySelector<HTMLButtonElement>(`[data-day="${stop.month + step[0]}-${stop.day + step[1]}"]:enabled`)
      ?.focus();
  };

  const counts = MOODS.map(() => 0);
  rows.forEach((row, month) =>
    row.forEach((day) => {
      const level = levelAt(keyOf(month, day));
      if (level) counts[level - 1] += 1;
    })
  );

  const showTip = (el: HTMLElement, month: number, day: number) => {
    const wrap = gridRef.current?.getBoundingClientRect();
    if (!wrap) return;
    const box = el.getBoundingClientRect();
    setTip({
      month,
      day,
      left: ((box.left - wrap.left + box.width / 2) / wrap.width) * 100,
      top: box.top - wrap.top - 8,
    });
  };

  return (
    <div className={CARD}>
      <CardHead
        icon={Grid3x3}
        tone="violet"
        title={`${year} in pixels`}
        sub={
          <>
            <CountUp value={counts.reduce((s, n) => s + n, 0)} /> days logged · one square a day, coloured by mood
          </>
        }
        right={
          firstYear < thisYear && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Previous year"
                disabled={year <= firstYear}
                onClick={() => turn(-1)}
                className="dl-btn dl-btn-ghost h-8 w-8 px-0"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Next year"
                disabled={year >= thisYear}
                onClick={() => turn(1)}
                className="dl-btn dl-btn-ghost h-8 w-8 px-0"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )
        }
      />
      <motion.div
        ref={gridRef}
        className="relative"
        onViewportEnter={() => setShown(true)}
        viewport={{ once: true, amount: 0.15 }}
        onMouseLeave={() => setTip(null)}
        onKeyDown={moveStop}
      >
        <div className="grid gap-y-[3px]" style={{ gridTemplateColumns: "minmax(0,28px) minmax(0,1fr)" }}>
          {rows.map((row, month) => (
            <div key={month} className="contents">
              <span className="self-center text-[10.5px] font-semibold text-[var(--dl-ink-3)]">{MONTHS[month]}</span>
              <div className="grid gap-[3px]" style={{ gridTemplateColumns: "repeat(31, minmax(0,1fr))" }}>
                {row.map((day, i) => {
                  const offset = offsetOf(month, day);
                  const future = offset > 0;
                  const mood = moodOf(levelAt(keyOf(month, day)));
                  const delay = `${(month + i) * 14}ms`;
                  return (
                    <button
                      key={day}
                      type="button"
                      disabled={future}
                      data-day={`${month}-${day}`}
                      tabIndex={stop.month === month && stop.day === day ? 0 : -1}
                      aria-label={`${longDate(new Date(year, month, day))}${mood ? `, ${mood.name}` : ""}`}
                      onMouseEnter={(e) => showTip(e.currentTarget, month, day)}
                      onFocus={(e) => {
                        setStop({ month, day });
                        showTip(e.currentTarget, month, day);
                      }}
                      onBlur={() => setTip(null)}
                      onClick={() => onOpen(offset)}
                      className="group relative aspect-square min-w-0 cursor-pointer rounded-[3px] hover:z-10 focus:outline-none focus-visible:z-10 disabled:cursor-default sm:rounded-[4px]"
                      style={{
                        opacity: shown ? 1 : 0,
                        transform: shown ? "scale(1)" : "scale(0.3)",
                        transition: `opacity 0.35s ${delay}, transform 0.5s cubic-bezier(0.34,1.56,0.64,1) ${delay}`,
                      }}
                    >
                      <span
                        className={`absolute inset-0 rounded-[inherit] transition-transform duration-200 ${
                          future ? "" : "group-hover:scale-[1.6] group-hover:shadow-md group-focus-visible:scale-[1.6]"
                        }`}
                        style={{
                          background: future ? "none" : (mood?.color ?? "var(--dl-track)"),
                          border: future ? "1px dashed var(--dl-line-2)" : undefined,
                          outline: offset === 0 ? "2px solid var(--dl-ink)" : undefined,
                          outlineOffset: 1,
                        }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        {tip && offsetOf(tip.month, tip.day) <= 0 && (
          <DayTip
            date={new Date(year, tip.month, tip.day)}
            level={levelAt(keyOf(tip.month, tip.day))}
            left={tip.left}
            top={tip.top}
            good={goodAt(keyOf(tip.month, tip.day))}
            above
          />
        )}
      </motion.div>
      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[var(--dl-line)] pt-4">
        {MOODS.map((m, i) => (
          <span key={m.name} className="flex items-center gap-1.5 text-[12.5px] text-[var(--dl-ink-2)]">
            <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: m.color }} />
            {m.name}
            <span className="font-semibold text-[var(--dl-ink)] tabular-nums">{counts[i]}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/* ---------- Focus garden ---------- */
const PETALS = ["#ff8fa6", "#9a7dff", "#ffd25e", "#5ec8ff", "#ff9ccf", "#2fd39a", "#ff8a65"];
const GARDEN_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SPREAD = [0, 13, -7.8, 26, -26, 7, -17, 20, -33, 33];

function FocusGarden({
  flowers,
  todayIdx,
  onPlant,
}: {
  flowers: number[];
  todayIdx: number;
  onPlant: () => void;
}) {
  const total = flowers.reduce((s, n) => s + n, 0);
  // Flowers there on arrival come up in a wave; ones planted since pop up at once
  const [atStart] = useState(flowers);
  return (
    <div className={CARD}>
      <CardHead
        icon={Sprout}
        tone="green"
        title="Focus garden"
        sub={
          <>
            Each focus session plants a flower · <CountUp value={total} /> this week
          </>
        }
      />
      <div
        className="relative overflow-hidden rounded-[18px]"
        style={{ background: "linear-gradient(#e2f0f8 0%, #f3f9ee 60%)" }}
      >
        <svg viewBox="0 0 560 300" className="block h-auto w-full" role="img" aria-label={`${total} flowers in the garden this week`}>
          <circle cx="500" cy="46" r="26" fill="#ffe08a" />
          <circle cx="500" cy="46" r="48" fill="#fff4c2" opacity="0.5" />
          <path d="M0 170 C 120 140, 240 160, 330 154 S 500 136, 560 150 L560 300 L0 300 Z" fill="#bcd9c0" />
          <path d="M0 230 C 160 216, 400 222, 560 218 L560 300 L0 300 Z" fill="#8fbf8c" />
          <rect x="14" y="252" width="532" height="34" rx="17" fill="#a8775a" />
          <rect x="14" y="252" width="532" height="10" rx="5" fill="#8c5f46" />
          <g className="anim-butterfly">
            <ellipse className="anim-wing" cx="-5" cy="0" rx="6" ry="8" fill="#c55cf5" />
            <g transform="scale(-1 1)">
              <ellipse className="anim-wing" cx="-5" cy="0" rx="6" ry="8" fill="#ff9ccf" />
            </g>
            <rect x="-1" y="-6" width="2" height="12" rx="1" fill="#0e1530" />
          </g>
          {flowers.flatMap((count, day) =>
            Array.from({ length: count }).map((_, i) => {
              const x = 57.14 + day * 74.286 + SPREAD[i % SPREAD.length];
              const height = 62 + ((day * 7 + i * 13) % 60);
              const y = 258 - height;
              const isNew = i >= (atStart[day] ?? 0);
              return (
                <motion.g
                  key={`${day}-${i}`}
                  initial={{ scale: 0, opacity: 0 }}
                  whileInView={{ scale: 1, opacity: 1 }}
                  viewport={{ once: true }}
                  transition={{
                    type: "spring",
                    stiffness: 220,
                    damping: 13,
                    delay: isNew ? 0 : day * 0.08 + i * 0.05,
                  }}
                  style={{ transformBox: "fill-box", transformOrigin: "50% 100%" }}
                >
                  <g className="anim-flower" style={{ animationDelay: `${-0.8 * ((day * 3 + i) % 5)}s` }}>
                    <path
                      d={`M${x} 258 C ${x - 4} ${258 - height * 0.4}, ${x + 4} ${258 - height * 0.7}, ${x} ${y}`}
                      stroke="#4e8a5a"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      fill="none"
                    />
                    <path d={`M${x} ${258 - height * 0.4} q -10 -2 -12 -10 q 9 0 12 10`} fill="#5d9a64" />
                    {[0, 72, 144, 216, 288].map((turn) => (
                      <ellipse
                        key={turn}
                        cx={x}
                        cy={y - 8}
                        rx="6"
                        ry="9.5"
                        fill={PETALS[(day + i) % PETALS.length]}
                        transform={`rotate(${turn} ${x} ${y})`}
                      />
                    ))}
                    <circle cx={x} cy={y} r="5.5" fill="#ffc53d" stroke="#ffffff" strokeWidth="1.2" />
                  </g>
                </motion.g>
              );
            })
          )}
          {GARDEN_DAYS.map((d, i) => (
            <text
              key={d}
              x={57.14 + i * 74.286}
              y="278"
              fontSize="11"
              fontWeight="600"
              textAnchor="middle"
              fill={i === todayIdx ? "#fff" : "#f3e4da"}
            >
              {d}
            </text>
          ))}
        </svg>
      </div>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-4">
        <div className="flex gap-1.5">
          {GARDEN_DAYS.map((d, i) => (
            <span
              key={d}
              title={`${d}: ${flowers[i]}`}
              className="flex h-7 min-w-7 items-center justify-center rounded-full px-1.5 text-[11.5px] font-bold tabular-nums"
              style={
                i === todayIdx
                  ? { background: "var(--dl-mint)", color: "var(--dl-on-tone)" }
                  : flowers[i]
                    ? { background: "var(--dl-mint-soft)", color: "var(--dl-mint)" }
                    : { background: "var(--dl-surface-2)", color: "var(--dl-ink-3)" }
              }
            >
              {flowers[i]}
            </span>
          ))}
        </div>
        <button
          type="button"
          onClick={(e) => {
            triggerBurst(e, "Planted", 700);
            onPlant();
          }}
          className="dl-btn dl-btn-primary"
          style={{ background: "var(--dl-mint)", color: "var(--dl-on-tone)" }}
        >
          <Sprout className="h-4 w-4" />
          Plant a seed
        </button>
      </div>
    </div>
  );
}
