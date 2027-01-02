"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Calendar,
  ArrowUpRight,
  Check,
  CheckSquare,
  Clock,
  Coffee,
  CornerDownLeft,
  Droplets,
  Footprints,
  Heart,
  HeartHandshake,
  HeartPulse,
  Leaf,
  Moon,
  MoonStar,
  NotebookPen,
  Repeat,
  RotateCcw,
  Search,
  Smile,
  Sparkles,
  Sun,
  Target,
  Wallet,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { requestDay } from "@/lib/calendar/pendingDay";
import { formatMonth, formatWeekday, fromKey, weekdayIndex } from "@/lib/dates";
import { find, type FindResult } from "@/lib/find";
import { pageShown, visiblePages } from "@/lib/look";
import { formatMoney } from "@/lib/money";
import { allows, useNotifyPrefs } from "@/lib/notify";
import { notAgain, nudgeDue, pickNudge, type Nudge, type NudgeKind } from "@/lib/nudges";
import { destination, parseQuickAdd as readQuickAdd, receipt } from "@/lib/quickAdd";
import { dayBlocks } from "@/lib/plan/link";
import { newId, usePlanner } from "@/lib/store";
import { addHabit, removeHabit } from "@/lib/today/habits";
import { NAV_ITEMS, SETTINGS_ITEM } from "./AppRail";
import { BlockAlert } from "./BlockAlert";
import { NightScene } from "./NightScene";
import { cardMotion, LEAVING, Scrim } from "./dialogMotion";
import { useDialog } from "./useDialog";
import "./closeDay.css";

const QUICK_MODES = [
  { id: "Auto", icon: Sparkles },
  { id: "Task", icon: CheckSquare },
  { id: "Event", icon: Calendar },
  { id: "Habit", icon: Repeat },
  { id: "Expense", icon: Wallet },
  { id: "Note", icon: NotebookPen },
  { id: "Health", icon: HeartPulse },
  { id: "Reading", icon: BookOpen },
  { id: "Goal", icon: Target },
  { id: "Mood", icon: Smile },
];

const FOUND_ICONS: Record<FindResult["kind"], typeof Clock> = { task: CheckSquare, block: Clock, event: Calendar };

const QUICK_SUGGESTIONS = [
  "Call Maa tomorrow at 6",
  "Chai ₹20",
  "Read 20 pages",
  "Yoga every Monday at 7",
  "Book flights by Friday",
  "Feeling great today",
  "2 glasses of water",
  "Note: ask Kabir about the brief",
];

export function QuickAddModal() {
  const { quickAddOpen } = usePlanner();
  // The window holds its own text, so it starts empty each time and leaves as it was
  return <AnimatePresence>{quickAddOpen && <QuickAddWindow key="quick-add" />}</AnimatePresence>;
}

function QuickAddWindow() {
  const {
    quickAddOpen,
    setQuickAddOpen,
    parseQuickAdd,
    dismissToast,
    change,
    todayKey,
    state,
    setActiveView,
    setNotesDrawerOpen,
  } = usePlanner();
  const [problem, setProblem] = useState("");
  const [mode, setMode] = useState("Auto");
  const [input, setInput] = useState("");
  const [done, setDone] = useState<ReturnType<typeof receipt> | null>(null);
  // A habit's Undo sits in the band: a pop-up's button is out of reach of Tab while this window is open
  const [undo, setUndo] = useState<(() => void) | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const ref = useDialog<HTMLDivElement>(quickAddOpen, () => setQuickAddOpen(false), "", true);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    const at = new Date();
    const read = readQuickAdd(input, mode, todayKey, at.getHours() * 60 + at.getMinutes());
    if (read.kind === "needs-input") {
      setProblem(read.message);
      setDone(null);
      return;
    }
    setUndo(null);
    setDone(
      receipt(read, todayKey, {
        water: state.waterGlasses >= 12,
        reading: !state.books.some((b) => b.status === "reading"),
      })
    );
    if (read.kind === "habit") {
      // A habit has its own module
      const id = newId("h");
      const name = read.name;
      change((s) => addHabit(s, id, { name, target: "", icon: "move", tone: "sky" }));
      setUndo(() => () => {
        change((s) => removeHabit(s, id)?.state ?? null);
        setDone(null);
        field.current?.focus();
      });
    } else {
      parseQuickAdd(input, mode, true);
      // The band below confirms it: the pop-up the add raised would say it twice
      dismissToast();
    }
    // Ready for the next one
    setInput("");
    field.current?.focus();
  };

  const openPage = () => {
    setQuickAddOpen(false);
    if (done?.open === "notes") setNotesDrawerOpen(true);
    else if (done) setActiveView(done.open);
  };

  return (
    <motion.div className="fixed inset-0 z-50 flex items-start justify-center pt-[9vh] px-3 sm:px-4" exit={LEAVING}>
      <Scrim label="Close modal" onClose={() => setQuickAddOpen(false)} className="bg-[#0e1530]/40 backdrop-blur-[2px]" />
      <motion.div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label="Quick add"
        {...cardMotion()}
        className="dl-scroll relative z-10 max-h-[88dvh] w-full max-w-[620px] overflow-y-auto rounded-[26px] bg-[var(--dl-surface)] shadow-2xl"
      >
        <div className="px-6 pt-6 pb-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] text-white shadow-md"
                style={{ background: "var(--dl-ai)" }}
              >
                <Sparkles className="h-[18px] w-[18px]" />
              </div>
              <div>
                <h2 className="dl-font-display text-[24px] leading-tight text-[var(--dl-ink)]">Quick add</h2>
                <p className="text-[13px] text-[var(--dl-ink-2)]">
                  Capture anything from anywhere. It lands on the right page.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setQuickAddOpen(false)}
              aria-label="Close quick add"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[var(--dl-ink-3)] hover:bg-[var(--dl-surface-2)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Mode chips: one sideways row on a phone, wrapped from there up */}
          <div className="dl-scroll mt-4 -mx-6 flex gap-[7px] overflow-x-auto px-6 py-1 sm:mx-0 sm:flex-wrap sm:px-0">
            {QUICK_MODES.map((m) => {
              const Icon = m.icon;
              const active = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setMode(m.id);
                    setProblem("");
                  }}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? "border-transparent bg-[var(--dl-primary-soft)] text-[var(--dl-primary)]"
                      : "border-[var(--dl-line)] bg-[var(--dl-surface)] text-[var(--dl-ink-2)] hover:bg-[var(--dl-surface-2)]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {m.id}
                </button>
              );
            })}
          </div>

          {/* Input */}
          <form
            onSubmit={submit}
            className="mt-3 flex items-center gap-2 rounded-2xl border-2 border-[var(--dl-line)] bg-[var(--dl-surface)] p-1.5 pl-3 focus-within:border-[var(--dl-primary)]/35"
          >
            <input
              ref={field}
              data-autofocus
              type="text"
              placeholder='Try "Call Maa tomorrow at 6" or "Chai ₹20"'
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                setProblem("");
              }}
              aria-label="What to add"
              aria-describedby={problem ? "quick-add-problem" : undefined}
              className="min-w-0 flex-1 bg-transparent text-[15px] text-[var(--dl-ink)] placeholder:text-[var(--dl-ink-3)] outline-none"
            />
            <button
              type="submit"
              disabled={!input.trim()}
              className="dl-btn-primary inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-[18px] text-[13px] font-semibold disabled:opacity-55 cursor-pointer"
            >
              Add
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
          {problem && (
            <p id="quick-add-problem" role="alert" className="mt-2 text-[12.5px] font-semibold text-[var(--dl-coral)]">
              {problem}
            </p>
          )}

          {/* Suggestions */}
          <div className="mt-4">
            <div className="dl-eyebrow mb-2">TRY ONE</div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setInput(s);
                    setProblem("");
                  }}
                  className="rounded-full bg-[var(--dl-soft-ink)] px-2 py-1 text-[11.5px] font-semibold text-[var(--dl-ink-2)] hover:bg-[var(--dl-primary-soft)] hover:text-[var(--dl-ink)] cursor-pointer transition-colors"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* The band says how to use the window, then what was just added */}
        <div
          role="status"
          className="flex min-h-[43px] items-center gap-2 border-t border-[var(--dl-line)] bg-[var(--dl-surface-2)] px-6 py-2.5 text-[12px] text-[var(--dl-ink-3)]"
        >
          {done ? (
            <>
              <Check className="h-3.5 w-3.5 shrink-0 text-[var(--dl-mint)]" strokeWidth={2.6} />
              <span className="min-w-0 flex-1 text-[12.5px] text-[var(--dl-ink)] [overflow-wrap:anywhere]">
                {done.text}
              </span>
              {undo && (
                <button
                  type="button"
                  onClick={undo}
                  className="-my-3 min-h-11 min-w-11 shrink-0 cursor-pointer text-[12.5px] font-semibold text-[var(--dl-primary)]"
                >
                  Undo
                </button>
              )}
              <button
                type="button"
                onClick={openPage}
                className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 text-[12.5px] font-semibold text-[var(--dl-primary)]"
              >
                Open
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </>
          ) : (
            <>
              <span className="hidden sm:inline pointer-coarse:hidden">
                Press{" "}
                <kbd className="rounded bg-[var(--dl-surface)] border border-[var(--dl-line)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--dl-ink)]">
                  N
                </kbd>{" "}
                on any page to open this ·{" "}
                <kbd className="rounded bg-[var(--dl-surface)] border border-[var(--dl-line)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--dl-ink)]">
                  Esc
                </kbd>{" "}
                to close
              </span>
              <span className="sm:hidden pointer-coarse:inline">
                Pick a type, or just type and the planner picks the page.
              </span>
            </>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}

export function CommandPalette() {
  const { commandOpen } = usePlanner();
  return <AnimatePresence>{commandOpen && <PaletteWindow key="palette" />}</AnimatePresence>;
}

function PaletteWindow() {
  const {
    commandOpen,
    setCommandOpen,
    setActiveView,
    toggleTheme,
    state,
    addWater,
    setCloseDayOpen,
    requestReset,
    setQuickAddOpen,
    account,
    syncStatus,
    parseQuickAdd,
    todayKey,
    mode,
  } = usePlanner();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState(0);
  const ref = useDialog<HTMLDivElement>(commandOpen, () => setCommandOpen(false), "", true);
  // A found event's day is asked for only once the palette has handed focus back (useDialog's
  // cleanup, which runs first): the day's drawer would otherwise lose the focus it just took
  const asked = useRef<string | null>(null);
  useEffect(() => {
    if (commandOpen || !asked.current) return;
    requestDay(asked.current);
    asked.current = null;
  }, [commandOpen]);

  const q = query.trim().toLowerCase();

  interface Row {
    key: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    run: () => void;
    /** A page: its icon sits on the surface, in the primary colour. */
    page?: boolean;
    /** Where it goes, beside the label. */
    to?: string;
    /** Why it cannot be added as typed. */
    problem?: string;
  }
  const matches = (words: string) => !q || words.toLowerCase().includes(q);

  // A page hidden in Settings is not offered: choosing it would only lead to Today
  const pages: Row[] = visiblePages(state, [...NAV_ITEMS, SETTINGS_ITEM])
    .filter((i) => matches(i.label))
    .map((item) => ({
      key: item.id,
      label: item.label,
      icon: item.icon,
      page: true,
      run: () => {
        setActiveView(item.id);
        setCommandOpen(false);
      },
    }));
  const actions: Row[] = [
    {
      label: "Quick add anything",
      icon: Sparkles,
      run: () => {
        setCommandOpen(false);
        setQuickAddOpen(true);
      },
    },
    {
      label: state.theme === "light" ? "Switch to dark mode" : "Switch to light mode",
      icon: state.theme === "light" ? Moon : Sun,
      run: () => {
        setCommandOpen(false);
        toggleTheme();
      },
    },
    {
      label: "Close the day review",
      icon: MoonStar,
      run: () => {
        setCommandOpen(false);
        setCloseDayOpen(true);
      },
    },
    // Not offered when signed in: it would overwrite the online copy
    ...(!account && syncStatus === "off"
      ? [
          {
            label: "Reset demo day",
            icon: RotateCcw,
            run: () => {
              requestReset();
            },
          },
        ]
      : []),
  ]
    .filter((a) => matches(a.label))
    .map((a) => ({ ...a, key: a.label }));
  const water = "Log a glass of water (+1)";
  const logs: Row[] = matches(`${water} drink a glass of water`)
    ? [
        {
          key: "water",
          label: water,
          icon: Droplets,
          run: () => {
            addWater(1);
            setCommandOpen(false);
          },
        },
      ]
    : [];

  // The planner's own items. While an account's planner is expected, nothing of the one behind it
  const found: Row[] =
    mode === "loading"
      ? []
      : find(state, query)
          .filter((item) => pageShown(state, item.view))
          .map((item) => ({
            key: `found:${item.kind}:${item.id}:${item.date}`,
            label: item.title,
            icon: FOUND_ICONS[item.kind],
            to: item.when,
            run: () => {
              if (item.view === "calendar") asked.current = item.date;
              setActiveView(item.view);
              setCommandOpen(false);
            },
          }));

  // Anything typed can be added. Its section comes after these, so Enter on "health"
  // still goes to Health and on "water" still logs a glass, and before Found, so
  // Enter on the words of an old item adds them again instead of opening it
  const add: Row[] = [];
  if (q) {
    const at = new Date();
    const read = readQuickAdd(query, "Auto", todayKey, at.getHours() * 60 + at.getMinutes());
    add.push({
      key: "add",
      label: `Add “${query.trim()}”`,
      icon: Sparkles,
      to: read.kind === "needs-input" ? undefined : destination(read, todayKey),
      problem: read.kind === "needs-input" ? read.message : undefined,
      run: () => {
        if (read.kind === "needs-input") return;
        parseQuickAdd(query, "Auto");
        setCommandOpen(false);
      },
    });
  }

  const sections = [
    { label: "Go to", rows: pages },
    { label: "Do", rows: actions },
    { label: "Log", rows: logs },
    { label: "Add", rows: add },
    { label: "Found", rows: found },
  ].filter((section) => section.rows.length > 0);

  // One list for the keyboard, in the order the rows appear
  const runs = sections.flatMap((section) => section.rows.map((row) => row.run));
  const selected = Math.min(picked, runs.length - 1);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      runs[selected]?.();
      return;
    }
    const to =
      e.key === "ArrowDown"
        ? (selected + 1) % runs.length
        : e.key === "ArrowUp"
        ? (selected - 1 + runs.length) % runs.length
        : e.key === "Home"
        ? 0
        : e.key === "End"
        ? runs.length - 1
        : null;
    if (to === null) return;
    e.preventDefault();
    setPicked(to);
    document.getElementById(`cmd-option-${to}`)?.scrollIntoView({ block: "nearest" });
  };

  const option = (index: number) => ({
    id: `cmd-option-${index}`,
    role: "option",
    "aria-selected": index === selected,
    tabIndex: -1,
    // Move, not enter: a list scrolling under a resting pointer must not steal the selection
    onMouseMove: () => setPicked(index),
    onClick: runs[index],
  });
  const rowTone = (index: number) => (index === selected ? "bg-[var(--dl-primary-soft)]" : "");

  let index = 0;
  return (
    <motion.div className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-3 sm:px-4" exit={LEAVING}>
      <Scrim label="Close palette" onClose={() => setCommandOpen(false)} className="bg-[#0e1530]/30 backdrop-blur-[3px]" />
      <motion.div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label="Search and commands"
        {...cardMotion({ y: -14, duration: 0.45, leaveY: -10 })}
        className="relative z-10 w-full max-w-[600px] overflow-hidden rounded-[24px] bg-[var(--dl-surface)] shadow-[0_30px_80px_-30px_rgba(14,21,48,0.55)]"
      >
        <div className="flex items-center gap-3 border-b border-[var(--dl-line)] px-4 py-3.5">
          <Search className="h-[18px] w-[18px] text-[var(--dl-ink-3)] shrink-0" />
          <input
            data-autofocus
            type="text"
            role="combobox"
            aria-label="Search and commands"
            aria-expanded="true"
            aria-controls="cmd-list"
            aria-autocomplete="list"
            aria-activedescendant={selected >= 0 ? `cmd-option-${selected}` : undefined}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPicked(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Search, or type “gym 6pm”"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-[var(--dl-ink)] placeholder:text-[var(--dl-ink-3)] outline-none"
          />
          <button
            type="button"
            onClick={() => setCommandOpen(false)}
            className="rounded-md border border-[var(--dl-line)] bg-[var(--dl-surface-2)] px-2 py-0.5 text-[11px] font-medium text-[var(--dl-ink-3)] cursor-pointer"
          >
            esc
          </button>
        </div>

        <div id="cmd-list" role="listbox" aria-label="Results" className="dl-scroll max-h-[60vh] overflow-y-auto p-2.5">
          {sections.map((section, s) => (
            <div
              key={section.label}
              role="group"
              aria-label={section.label}
              className={s > 0 ? "mt-2 border-t border-[var(--dl-line)] pt-2" : ""}
            >
              <div className="dl-eyebrow px-3 pt-1 pb-2">{section.label}</div>
              {section.rows.map((row) => {
                const Icon = row.icon;
                const idx = index++;
                return (
                  <button
                    key={row.key}
                    type="button"
                    {...option(idx)}
                    aria-disabled={row.problem ? true : undefined}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] font-medium text-[var(--dl-ink)] transition-colors cursor-pointer ${rowTone(idx)}`}
                  >
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                        row.page
                          ? "bg-[var(--dl-surface)] text-[var(--dl-primary)] shadow-xs border border-[var(--dl-line)]/50"
                          : "bg-[var(--dl-surface-2)] text-[var(--dl-ink-2)]"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{row.label}</span>
                      {row.problem && <span className="block text-[12px] text-[var(--dl-ink-3)]">{row.problem}</span>}
                    </span>
                    {row.to && <span className="shrink-0 text-[12px] font-normal text-[var(--dl-ink-2)]">{row.to}</span>}
                    {idx === selected && !row.problem && (
                      <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-[var(--dl-primary)]" />
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
}

/** Counts up to `to` once it is on screen. It reads `to` wherever frames never come. */
function CountUp({ to, delay, format }: { to: number; delay: number; format: (n: number) => string }) {
  const [shown, setShown] = useState(to);
  useEffect(() => {
    setShown(to);
    if (typeof requestAnimationFrame !== "function" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
      return;
    let frame = 0;
    let from: number | null = null;
    const step = (at: number) => {
      from ??= at;
      const part = Math.min(1, Math.max(0, (at - from - delay) / 700));
      setShown(Math.round(to * (1 - (1 - part) ** 3)));
      if (part < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [to, delay]);
  return <>{format(shown)}</>;
}

const plain = (n: number) => String(n);

export function CloseDayModal() {
  const { closeDayOpen, setCloseDayOpen, state, addJournalEntry, todayKey, greetName } = usePlanner();
  const [reflection, setReflection] = useState("");
  const [stage, setStage] = useState<"winding" | "summary">("winding");
  const heading = useRef<HTMLHeadingElement>(null);
  const ref = useDialog<HTMLDivElement>(closeDayOpen, () => setCloseDayOpen(false));

  useEffect(() => {
    if (!closeDayOpen) {
      setStage("winding");
      return;
    }
    // Nothing winds down for someone who asked for less motion
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const timer = setTimeout(() => setStage("summary"), still ? 0 : 2400);
    return () => clearTimeout(timer);
  }, [closeDayOpen]);

  // The timer takes "Skip" away too: a keyboard that was on it would be left on the page behind
  useEffect(() => {
    if (stage === "summary" && !ref.current?.contains(document.activeElement)) heading.current?.focus();
  }, [stage, ref]);

  const todayIdx = weekdayIndex(todayKey);
  const ratio = (value: number, goal: number) => (goal > 0 ? Math.min(1, value / goal) : 0);
  /** One figure on the postcard; `goal` gives it "/goal" and a bar. */
  const stat = (label: string, tone: string, value: number, goal?: number, unit?: string, format = plain) => ({
    label,
    tone,
    value,
    goal,
    unit,
    format,
    part: goal === undefined ? null : ratio(value, goal),
  });
  const stats = [
    stat("Tasks ticked", "--dl-tone-violet", state.tasks.filter((t) => t.done).length, state.tasks.length),
    stat("Habits", "--dl-coral", state.habits.filter((h) => h.days[todayIdx] || h.doneToday).length, state.habits.length),
    stat("Focus sessions", "--dl-mint", state.focusSessionsDone, state.focusSessionsTotal),
    stat("Blocks done", "--dl-primary", dayBlocks(state).filter((b) => b.done).length, dayBlocks(state).length),
    stat("Water", "--dl-sky", state.waterGlasses, state.waterGoal, "glasses"),
    stat("Steps", "--dl-mint", state.steps, state.stepsGoal),
    stat("Focus time", "--dl-tone-violet", state.focusMinutesToday, undefined, "min"),
    stat("Spent", "--dl-amber", state.expenses.reduce((sum, e) => sum + e.amount, 0), undefined, undefined, (n) =>
      formatMoney(n, { round: true }),
    ),
    stat("Grateful for", "--dl-tone-pink", state.gratitude.filter((line) => line.trim()).length, 3),
  ];

  const saveAndClose = () => {
    if (reflection.trim()) {
      addJournalEntry("Evening wrap-up", reflection, "Good", ["daily"]);
    }
    setReflection("");
    setCloseDayOpen(false);
  };

  const card = (
    <motion.div key="close-day" className="fixed inset-0 z-50 flex items-center justify-center px-4" exit={LEAVING}>
      <Scrim label="Close modal" onClose={() => setCloseDayOpen(false)} className="bg-[#0e1530]/45 backdrop-blur-md" />
      <motion.div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label="Close the day"
        {...cardMotion({ y: 20, scale: 0.94, leaveScale: 0.96, leave: 0.34 })}
        // No card of its own: the scene and the postcard over it are the two pieces
        className="dl-scroll relative z-10 max-h-[calc(100dvh-24px)] w-full max-w-[680px] overflow-x-hidden overflow-y-auto overscroll-contain rounded-[28px]"
      >
        {/* Landscape Winding-down header */}
        <div className="dl-light relative h-[220px] sm:h-[clamp(240px,calc(100dvh-540px),400px)] overflow-hidden rounded-[28px]">
          <svg viewBox="0 0 900 320" preserveAspectRatio="xMidYMax slice" className="h-full w-full block">
            <defs>
              <linearGradient id="cdSky" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={stage === "winding" ? "#6cc0ff" : "#222f78"} />
                <stop offset="100%" stopColor={stage === "winding" ? "#dff3ff" : "#e57f8a"} />
              </linearGradient>
              <filter id="cdPaper" x="-10%" y="-30%" width="120%" height="160%">
                <feDropShadow dx="0" dy="-5" stdDeviation="5" floodColor="#0b1030" floodOpacity="0.28" />
              </filter>
            </defs>
            <rect width="900" height="320" fill="url(#cdSky)" />
            <g
              style={{
                transform: `translate(430px, ${stage === "winding" ? "76px" : "180px"})`,
                transition: "transform 1.4s cubic-bezier(0.22,1,0.36,1)",
              }}
            >
              <circle r="48" fill="#fff6c8" opacity="0.55" />
              <circle r="34" fill="#ffe07a" />
              <circle r="24" fill="#ffbf3a" />
            </g>
            {stage === "winding" && (
              <g className="anim-balloon" transform="translate(260, 118)">
                <path d="M0 -18 C 14 -18, 15 -4, 3 6 L -3 6 C -15 -4, -14 -18, 0 -18 Z" fill="#ff5d6c" />
                <rect x="-3" y="9" width="6" height="5" rx="1" fill="#8a5a3c" />
              </g>
            )}
            <path d="M-20 340 V172 Q 200 144 450 166 T 920 156 V340 Z" fill="#f7d66b" filter="url(#cdPaper)" />
            <path d="M-20 340 V218 Q 220 186 480 218 T 920 202 V340 Z" fill="#7cd899" filter="url(#cdPaper)" />
            <path d="M-20 340 V258 Q 260 232 520 264 T 920 246 V340 Z" fill="#37ba92" filter="url(#cdPaper)" />
            <path d="M-20 340 V290 Q 300 274 600 292 T 920 282 V340 Z" fill="#2f53db" filter="url(#cdPaper)" />
          </svg>
          {stage === "summary" && <NightScene />}
          <div className="absolute inset-0 flex flex-col justify-between p-6">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-white/90">
                  CLOSING THE DAY
                </div>
                {/* Focus starts here, not on a button: a space typed early would press it */}
                <h2
                  ref={heading}
                  tabIndex={-1}
                  data-autofocus
                  className="dl-font-display text-[40px] sm:text-[48px] leading-none text-white mt-1 drop-shadow-sm outline-none"
                >
                  {stage === "winding" ? "Winding down…" : greetName ? `Rest well, ${greetName}.` : "Rest well."}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setCloseDayOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#0e1530] shadow-md cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {stage === "winding" && (
              <button
                type="button"
                onClick={() => {
                  setStage("summary");
                  heading.current?.focus(); // this button is about to go
                }}
                className="self-end rounded-full bg-white/90 px-3.5 py-1.5 text-[11.5px] font-semibold text-[#0e1530] shadow-sm cursor-pointer"
              >
                Skip →
              </button>
            )}
          </div>
        </div>

        {stage === "summary" && (
          <div className="cd-postcard relative z-10 mx-3 -mt-[72px] mb-3 rounded-[22px] border border-[var(--dl-line)] bg-[var(--dl-surface)] p-4 shadow-[0_8px_20px_-12px_rgba(14,21,48,0.55)] sm:mx-6 sm:-mt-[104px] sm:p-6">
            <div className="flex items-start justify-between gap-3 border-b border-[var(--dl-line)] pb-3">
              <div>
                <div className="dl-eyebrow">Postcard from today</div>
                <div className="dl-font-display mt-1 text-[27px] leading-tight text-[var(--dl-ink)]">
                  {formatWeekday(todayKey)} {fromKey(todayKey).getDate()} {formatMonth(todayKey)}
                </div>
              </div>
              {/* The stamp */}
              <span
                aria-hidden="true"
                className="flex h-12 w-12 shrink-0 rotate-6 items-center justify-center rounded-lg border-2 border-dashed border-[var(--dl-primary)] text-[var(--dl-primary)]"
              >
                <MoonStar className="h-5 w-5" />
              </span>
            </div>

            <dl className="mt-3 grid grid-cols-3 gap-2 sm:gap-3">
              {stats.map((item, i) => (
                <div
                  key={item.label}
                  className="cd-stat flex min-w-0 flex-col rounded-2xl bg-[var(--dl-surface-2)] p-2.5 sm:p-3"
                  style={{ "--i": i } as React.CSSProperties}
                >
                  {/* Toned towards the ink, so the small words stay readable in both themes */}
                  <dt
                    className="text-[11px] font-semibold leading-tight"
                    style={{ color: `color-mix(in srgb, var(${item.tone}) 65%, var(--dl-ink))` }}
                  >
                    {item.label}
                  </dt>
                  <dd className="dl-font-display mt-1 text-[21px] leading-tight text-[var(--dl-ink)] tabular-nums [overflow-wrap:anywhere] sm:text-[26px]">
                    <CountUp to={item.value} delay={i * 55 + 150} format={item.format} />
                    {item.goal !== undefined && <span className="text-[13px] text-[var(--dl-ink-3)]">/{item.goal}</span>}
                    {item.unit && <span className="text-[13px] text-[var(--dl-ink-3)]"> {item.unit}</span>}
                  </dd>
                  {item.part !== null && (
                    <span aria-hidden="true" className="mt-auto block pt-2">
                      <span className="block h-1.5 overflow-hidden rounded-full bg-[var(--dl-line)]">
                        <span
                          className="cd-bar block h-full rounded-full"
                          style={
                            {
                              "--i": i,
                              width: `${item.part * 100}%`,
                              background: `var(${item.tone})`,
                            } as React.CSSProperties
                          }
                        />
                      </span>
                    </span>
                  )}
                </div>
              ))}
            </dl>

            <label className="mt-4 block">
              <span className="dl-eyebrow">ONE LINE FOR TOMORROW</span>
              <textarea
                rows={2}
                value={reflection}
                onChange={(e) => setReflection(e.target.value)}
                placeholder="What felt easy today? What can wait until Monday?"
                className="mt-2 w-full rounded-2xl border border-[var(--dl-line)] bg-[var(--dl-surface-2)] p-3 text-[16px] text-[var(--dl-ink)] outline-none focus:border-[var(--dl-primary)] sm:text-[13.5px]"
              />
            </label>

            <div className="mt-3 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setCloseDayOpen(false)}
                className="dl-btn-ghost min-h-11 rounded-full px-4 py-2 text-[13px] font-medium cursor-pointer"
              >
                Not yet
              </button>
              <button
                type="button"
                onClick={saveAndClose}
                className="min-h-11 rounded-full px-6 py-2 text-[13px] font-semibold text-white shadow-md cursor-pointer transition-transform hover:scale-[1.03] active:scale-[0.97]"
                // Darker than --dl-ai at its light end, for white words
                style={{ background: "linear-gradient(135deg, #3451e8 0%, #6d4aff 60%, #9b3fd1 100%)" }}
              >
                Good night
              </button>
            </div>
          </div>
        )}
      </motion.div>
    </motion.div>
  );

  // Once closed, the last card drawn is the one that fades away
  return <AnimatePresence>{closeDayOpen && card}</AnimatePresence>;
}

export const NUDGE_LOOK: Record<NudgeKind, { Icon: typeof Droplets; tone: string }> = {
  water: { Icon: Droplets, tone: "#1d8fe1" },
  plant: { Icon: Leaf, tone: "#0e9f6e" },
  block: { Icon: Calendar, tone: "#f5a700" },
  bill: { Icon: Wallet, tone: "#f5a700" },
  habit: { Icon: Repeat, tone: "#e5486a" },
  task: { Icon: CheckSquare, tone: "#3451e8" },
  focus: { Icon: Sparkles, tone: "#7c5cff" },
  birthday: { Icon: HeartHandshake, tone: "#e5486a" },
};

export function LiveToast() {
  const {
    toast,
    dismissToast,
    state,
    todayKey,
    quickAddOpen,
    commandOpen,
    closeDayOpen,
    notesDrawerOpen,
    selectedBlockId,
    resetOpen,
    firstSignIn,
  } = usePlanner();
  const prefs = useNotifyPrefs();
  /** The planned block whose own card is up, if any. */
  const carded = useRef<string | null>(null);
  const [nudge, setNudge] = useState<(Nudge & { at: number }) | null>(null);
  const dialogOpen = Boolean(
    quickAddOpen || commandOpen || closeDayOpen || notesDrawerOpen || selectedBlockId || resetOpen || firstSignIn
  );
  // The timer reads the latest values without restarting on every edit
  const latest = useRef({ state, todayKey, prefs, busy: false });
  latest.current = { state, todayKey, prefs, busy: dialogOpen || Boolean(toast) };

  useEffect(() => {
    const startedAt = Date.now();
    let lastAt: number | null = null;
    let lastId: string | null = null;
    const tick = setInterval(() => {
      const now = Date.now();
      const { state, todayKey, prefs, busy } = latest.current;
      if (!nudgeDue(now, startedAt, lastAt)) return;
      // Other windows (account, drawers, weekly review) mark themselves in the page
      if (busy || document.hidden || document.querySelector('[aria-modal="true"]')) return;
      const at = new Date(now);
      const skip = notAgain(now, lastAt, lastId);
      const next = pickNudge(
        state,
        todayKey,
        at.getHours() * 60 + at.getMinutes(),
        skip,
        (kind) => allows(prefs, "site", kind),
        carded.current,
      );
      if (!next) return;
      lastAt = now;
      lastId = next.id;
      setNudge({ ...next, at: now });
    }, 2000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    if (!nudge) return;
    const hide = setTimeout(() => setNudge(null), 5200);
    return () => clearTimeout(hide);
  }, [nudge]);

  // Switched off while its pop-up is on screen
  useEffect(() => {
    if (nudge && !allows(prefs, "site", nudge.kind)) setNudge(null);
  }, [nudge, prefs]);

  const bgMap = {
    green: "#0e9f6e",
    coral: "#e5486a",
    sky: "#1d8fe1",
    blue: "#3451e8",
    violet: "#7c5cff",
    sun: "#f5a700",
    pink: "#e0559b",
    ink: "#0e1530",
  };

  const ActionIcon = toast
    ? toast.icon === "steps"
      ? Footprints
      : toast.icon === "heart"
      ? Heart
      : toast.icon === "water"
      ? Droplets
      : toast.icon === "coffee"
      ? Coffee
      : toast.icon === "plant"
      ? Leaf
      : toast.icon === "sparkle"
      ? Sparkles
      : Check
    : Check;

  const active = toast
    ? {
        key: `action-${toast.id}`,
        title: toast.title,
        body: toast.subtitle,
        tone: bgMap[toast.tone],
        Icon: ActionIcon,
        // Answers what was just done, often in a window: above them all, under SaveNotice
        layer: "z-[108]",
        onDismiss: dismissToast,
      }
    : nudge && !dialogOpen
    ? {
        key: `ambient-${nudge.id}-${nudge.at}`,
        title: nudge.title,
        body: nudge.body,
        ...NUDGE_LOOK[nudge.kind],
        layer: "z-30",
        onDismiss: () => setNudge(null),
      }
    : null;

  return (
    <>
    <div aria-live="polite">
      <AnimatePresence mode="wait">
        {active && (
          <motion.div
            key={active.key}
            initial={{ opacity: 0, y: 24, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 320, damping: 26 }}
            onClick={active.onDismiss}
            // Placed here and not on the wrapper, so a leaving pop-up keeps its layer
            className={`fixed bottom-[calc(148px+env(safe-area-inset-bottom))] left-[calc(16px+env(safe-area-inset-left))] md:bottom-6 md:left-[calc(112px+env(safe-area-inset-left))] ${active.layer} flex w-[290px] cursor-pointer items-center gap-3 rounded-2xl bg-[var(--dl-surface)]/95 p-3 backdrop-blur-xl border border-[var(--dl-line)]/60`}
            style={{ boxShadow: "0 20px 50px -20px rgba(14,21,48,0.45)" }}
          >
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white"
              style={{ background: active.tone }}
            >
              <active.Icon className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--dl-ink)]">
                <span className="truncate">{active.title}</span>
                <span className="dl-live ml-auto shrink-0" />
              </p>
              <p className="truncate text-[12px] text-[var(--dl-ink-2)]">{active.body}</p>
            </div>
            {toast?.action && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toast.action?.run();
                }}
                className="dl-btn-ghost shrink-0 cursor-pointer rounded-full px-3 py-1.5 text-[11.5px] font-semibold"
              >
                {toast.action.label}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
    <BlockAlert hidden={dialogOpen} showing={carded} />
    </>
  );
}

export function ResetDialog() {
  const { resetOpen: asked, cancelReset, resetDemo, account } = usePlanner();
  const resetOpen = asked && !account;
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!resetOpen) return;
    const opener = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        cancelReset();
        return;
      }
      if (e.key === "Tab") {
        // Only two controls: keep the focus between them
        e.preventDefault();
        (document.activeElement === cancelRef.current ? confirmRef : cancelRef).current?.focus();
        return;
      }
      // Planner shortcuts would open windows behind this dialog
      const command = e.metaKey || e.ctrlKey;
      if ((command && e.key.toLowerCase() === "k") || (!command && e.key.toLowerCase() === "n")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      opener?.focus?.({ preventScroll: true });
    };
  }, [resetOpen, cancelReset]);

  const card = (
    <motion.div key="reset" className="fixed inset-0 z-50 flex items-center justify-center px-4" exit={LEAVING}>
      <Scrim label="Close modal" tabIndex={-1} onClose={cancelReset} className="bg-[#0e1530]/45 backdrop-blur-md" />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="reset-title"
        aria-describedby="reset-body"
        {...cardMotion()}
        className="relative z-10 w-full max-w-[420px] overflow-hidden rounded-[26px] border border-[var(--dl-line)] bg-[var(--dl-surface)] p-6 shadow-2xl"
      >
        <h2 id="reset-title" className="dl-font-display text-[25px] leading-tight text-[var(--dl-ink)]">
          Reset the demo day?
        </h2>
        <p id="reset-body" className="mt-2 text-[13px] text-[var(--dl-ink-2)]">
          This replaces your tasks, history and notes with the demo. A copy is kept, and you can undo right after.
        </p>
        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            ref={cancelRef}
            type="button"
            onClick={cancelReset}
            className="dl-btn-ghost rounded-full px-4 py-2 text-[13px] font-medium cursor-pointer"
          >
            Cancel
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={resetDemo}
            className="dl-btn-primary rounded-full px-5 py-2 text-[13px] font-semibold cursor-pointer"
          >
            Reset
          </button>
        </div>
      </motion.div>
    </motion.div>
  );

  return <AnimatePresence>{resetOpen && card}</AnimatePresence>;
}

/** Stays until dismissed or until a save succeeds again. */
export function SaveNotice() {
  const { notice, dismissNotice } = usePlanner();
  if (!notice) return null;
  return (
    <div
      role="alert"
      className="fixed inset-x-4 top-4 z-[110] mx-auto flex max-w-[480px] items-center gap-3 rounded-2xl border border-[var(--dl-line)] bg-[var(--dl-surface)] p-3 shadow-2xl anim-in"
    >
      <p className="min-w-0 flex-1 text-[13px] font-semibold text-[var(--dl-ink)]">{notice}</p>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={dismissNotice}
        className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl text-[var(--dl-ink-3)] hover:bg-[var(--dl-surface-2)]"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
