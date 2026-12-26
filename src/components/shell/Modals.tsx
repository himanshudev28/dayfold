"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  CheckSquare,
  Coffee,
  CornerDownLeft,
  Droplets,
  Footprints,
  Heart,
  HeartHandshake,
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
import { usePlanner } from "@/lib/store";
import { NAV_ITEMS } from "./AppRail";

const QUICK_MODES = [
  { id: "Auto", icon: Sparkles },
  { id: "Task", icon: CheckSquare },
  { id: "Event", icon: Calendar },
  { id: "Habit", icon: Repeat },
  { id: "Expense", icon: Wallet },
  { id: "Note", icon: NotebookPen },
  { id: "Health", icon: Droplets },
  { id: "Reading", icon: BookOpen },
  { id: "Goal", icon: Target },
  { id: "Mood", icon: Smile },
];

const QUICK_SUGGESTIONS = [
  "Call mum tomorrow at 6",
  "Coffee $4.50",
  "Read 20 pages",
  "Yoga every Monday at 7",
  "Book flights by Friday",
  "Feeling great today",
  "2 glasses of water",
  "Note: ask Leo about the brief",
];

export function QuickAddModal() {
  const { quickAddOpen, setQuickAddOpen, parseQuickAdd } = usePlanner();
  const [mode, setMode] = useState("Auto");
  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (quickAddOpen) {
      setTimeout(() => inputRef.current?.focus(), 60);
    } else {
      setInput("");
      setMode("Auto");
    }
  }, [quickAddOpen]);

  if (!quickAddOpen) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    parseQuickAdd(input, mode);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4">
      <button
        type="button"
        aria-label="Close modal"
        onClick={() => setQuickAddOpen(false)}
        className="absolute inset-0 bg-[#0e1530]/25 backdrop-blur-md"
      />
      <div className="relative z-10 w-full max-w-[600px] overflow-hidden rounded-[26px] border border-[var(--dl-line)] bg-[var(--dl-surface)] p-6 shadow-2xl anim-in">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white shadow-md"
              style={{ background: "var(--dl-ai)" }}
            >
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="dl-font-display text-[25px] leading-tight text-[var(--dl-ink)]">
                Quick add
              </h2>
              <p className="text-[13px] text-[var(--dl-ink-2)]">
                Capture anything from anywhere. It lands on the right page.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setQuickAddOpen(false)}
            aria-label="Close quick add"
            className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--dl-ink-3)] hover:bg-[var(--dl-surface-2)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode chips */}
        <div className="mt-5 flex flex-wrap gap-2">
          {QUICK_MODES.map((m) => {
            const Icon = m.icon;
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-medium transition-colors cursor-pointer ${
                  active
                    ? "border-[var(--dl-primary)]/40 bg-[var(--dl-primary-soft)] text-[var(--dl-primary)]"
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
          className="mt-5 flex items-center gap-2 rounded-2xl border border-[var(--dl-line)] bg-[var(--dl-surface)] p-1.5 pl-4 focus-within:border-[var(--dl-primary)] focus-within:ring-4 focus-within:ring-[var(--dl-primary-soft)]"
        >
          <input
            ref={inputRef}
            type="text"
            placeholder='Try "Call mum tomorrow at 6" or "Coffee $4.50"'
            value={input}
            onChange={(e) => setInput(e.target.value)}
            className="min-w-0 flex-1 bg-transparent text-[15px] text-[var(--dl-ink)] placeholder:text-[var(--dl-ink-3)] outline-none"
          />
          <button
            type="submit"
            disabled={!input.trim()}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-4 text-[13px] font-semibold text-white transition-all disabled:opacity-45 cursor-pointer"
            style={{ background: "var(--dl-primary)" }}
          >
            Add
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        {/* Suggestions */}
        <div className="mt-5">
          <div className="dl-eyebrow mb-2.5">TRY ONE</div>
          <div className="flex flex-wrap gap-2">
            {QUICK_SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setInput(s)}
                className="rounded-full bg-[var(--dl-primary-soft)]/70 px-3 py-1.5 text-[12px] font-medium text-[var(--dl-ink)] hover:bg-[var(--dl-primary-soft)] cursor-pointer transition-colors"
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 flex items-center gap-2 border-t border-[var(--dl-line)] pt-3.5 text-[11.5px] text-[var(--dl-ink-3)]">
          <span>Press</span>
          <kbd className="rounded bg-[var(--dl-surface-2)] border border-[var(--dl-line)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--dl-ink)]">
            N
          </kbd>
          <span>on any page to open this ·</span>
          <kbd className="rounded bg-[var(--dl-surface-2)] border border-[var(--dl-line)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--dl-ink)]">
            Esc
          </kbd>
          <span>to close</span>
        </div>
      </div>
    </div>
  );
}

export function CommandPalette() {
  const {
    commandOpen,
    setCommandOpen,
    setActiveView,
    toggleTheme,
    state,
    addWater,
    setCloseDayOpen,
    resetDemo,
    setQuickAddOpen,
  } = usePlanner();
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (commandOpen) {
      setTimeout(() => inputRef.current?.focus(), 60);
    } else {
      setQuery("");
    }
  }, [commandOpen]);

  if (!commandOpen) return null;

  const q = query.trim().toLowerCase();
  const navMatches = NAV_ITEMS.filter((i) => !q || i.label.toLowerCase().includes(q));
  const actions = [
    {
      label: "Quick add anything",
      icon: Sparkles,
      run: () => {
        setCommandOpen(false);
        setQuickAddOpen(true);
      },
    },
    {
      label: "Log a glass of water (+1)",
      icon: Droplets,
      run: () => {
        addWater(1);
        setCommandOpen(false);
      },
    },
    {
      label: state.theme === "light" ? "Switch to dark mode" : "Switch to light mode",
      icon: state.theme === "light" ? Moon : Sun,
      run: () => {
        toggleTheme();
        setCommandOpen(false);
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
    {
      label: "Reset demo day",
      icon: RotateCcw,
      run: () => {
        resetDemo();
        setCommandOpen(false);
      },
    },
  ].filter((a) => !q || a.label.toLowerCase().includes(q));

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4">
      <button
        type="button"
        aria-label="Close palette"
        onClick={() => setCommandOpen(false)}
        className="absolute inset-0 bg-[#0e1530]/25 backdrop-blur-md"
      />
      <div className="relative z-10 w-full max-w-[600px] overflow-hidden rounded-[22px] border border-[var(--dl-line)] bg-[var(--dl-surface)] shadow-2xl anim-in">
        <div className="flex items-center gap-3 border-b border-[var(--dl-line)] px-4 py-3.5">
          <Search className="h-[18px] w-[18px] text-[var(--dl-ink-3)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder='Type "gym 6pm", "log 20 pages", "health"...'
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

        <div className="dl-scroll max-h-[60vh] overflow-y-auto p-2.5">
          {navMatches.length > 0 && (
            <div>
              <div className="dl-eyebrow px-3 pt-1 pb-2">GO TO</div>
              {navMatches.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      setCommandOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
                      idx === 0 && !q
                        ? "bg-[var(--dl-primary-soft)] text-[var(--dl-ink)]"
                        : "hover:bg-[var(--dl-surface-2)] text-[var(--dl-ink)]"
                    }`}
                  >
                    <span className="flex items-center gap-3 text-[14px] font-medium">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--dl-surface)] text-[var(--dl-primary)] shadow-xs border border-[var(--dl-line)]/50">
                        <Icon className="h-4 w-4" />
                      </span>
                      {item.label}
                    </span>
                    {idx === 0 && !q && (
                      <CornerDownLeft className="h-3.5 w-3.5 text-[var(--dl-primary)]" />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {actions.length > 0 && (
            <div className="mt-2 border-t border-[var(--dl-line)] pt-2">
              <div className="dl-eyebrow px-3 pt-1 pb-2">DO</div>
              {actions.map((a) => {
                const Icon = a.icon;
                return (
                  <button
                    key={a.label}
                    type="button"
                    onClick={a.run}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] font-medium text-[var(--dl-ink)] hover:bg-[var(--dl-surface-2)] cursor-pointer"
                  >
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--dl-surface-2)] text-[var(--dl-ink-2)]">
                      <Icon className="h-4 w-4" />
                    </span>
                    {a.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function CloseDayModal() {
  const { closeDayOpen, setCloseDayOpen, state, addJournalEntry, setActiveView } = usePlanner();
  const [reflection, setReflection] = useState("");
  const [stage, setStage] = useState<"winding" | "summary">("winding");

  useEffect(() => {
    if (!closeDayOpen) {
      setStage("winding");
      return;
    }
    const timer = setTimeout(() => setStage("summary"), 1700);
    return () => clearTimeout(timer);
  }, [closeDayOpen]);

  if (!closeDayOpen) return null;

  const doneTasks = state.tasks.filter((t) => t.done).length;
  const habitsDone = state.habits.filter((h) => h.days[5] || h.doneToday).length;

  const saveAndClose = () => {
    if (reflection.trim()) {
      addJournalEntry("Evening wrap-up", reflection, "Good", ["daily"]);
    }
    setReflection("");
    setCloseDayOpen(false);
    setActiveView("journal");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
      <button
        type="button"
        aria-label="Close modal"
        onClick={() => setCloseDayOpen(false)}
        className="absolute inset-0 bg-[#0e1530]/45 backdrop-blur-md"
      />
      <div className="relative z-10 w-full max-w-[680px] overflow-hidden rounded-[26px] border border-[var(--dl-line)] bg-[var(--dl-surface)] shadow-2xl anim-in">
        {/* Landscape Winding-down header */}
        <div className="dl-light relative h-[220px] sm:h-[260px] overflow-hidden">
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
            <g className="anim-balloon" transform="translate(260, 118)">
              <path d="M0 -18 C 14 -18, 15 -4, 3 6 L -3 6 C -15 -4, -14 -18, 0 -18 Z" fill="#ff5d6c" />
              <rect x="-3" y="9" width="6" height="5" rx="1" fill="#8a5a3c" />
            </g>
            <path d="M-20 340 V172 Q 200 144 450 166 T 920 156 V340 Z" fill="#f7d66b" filter="url(#cdPaper)" />
            <path d="M-20 340 V218 Q 220 186 480 218 T 920 202 V340 Z" fill="#7cd899" filter="url(#cdPaper)" />
            <path d="M-20 340 V258 Q 260 232 520 264 T 920 246 V340 Z" fill="#37ba92" filter="url(#cdPaper)" />
            <path d="M-20 340 V290 Q 300 274 600 292 T 920 282 V340 Z" fill="#2f53db" filter="url(#cdPaper)" />
          </svg>
          <div className="absolute inset-0 flex flex-col justify-between p-6">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-white/90">
                  CLOSING THE DAY
                </div>
                <h2 className="dl-font-display text-[40px] sm:text-[48px] leading-none text-white mt-1 drop-shadow-sm">
                  {stage === "winding" ? "Winding down…" : "Good night, Himanshu."}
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
                onClick={() => setStage("summary")}
                className="self-end rounded-full bg-white/90 px-3.5 py-1.5 text-[11.5px] font-semibold text-[#0e1530] shadow-sm cursor-pointer"
              >
                Skip →
              </button>
            )}
          </div>
        </div>

        {/* Summary & reflection */}
        <div className="p-6">
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: "Tasks done", value: `${doneTasks}/${state.tasks.length}` },
              { label: "Focus", value: `${state.focusSessionsDone}/${state.focusSessionsTotal}` },
              { label: "Habits", value: `${habitsDone}/${state.habits.length}` },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-2xl bg-[var(--dl-surface-2)] p-3.5 text-center"
              >
                <div className="dl-font-display text-[28px] leading-none text-[var(--dl-ink)]">
                  {stat.value}
                </div>
                <div className="text-[11px] text-[var(--dl-ink-3)] mt-1">{stat.label}</div>
              </div>
            ))}
          </div>

          <label className="block mt-5">
            <span className="dl-eyebrow">ONE LINE FOR TOMORROW</span>
            <textarea
              rows={3}
              value={reflection}
              onChange={(e) => setReflection(e.target.value)}
              placeholder="What felt easy today? What can wait until Monday?"
              className="mt-2 w-full rounded-2xl border border-[var(--dl-line)] bg-[var(--dl-surface-2)] p-3 text-[13.5px] text-[var(--dl-ink)] outline-none focus:border-[var(--dl-primary)]"
            />
          </label>

          <div className="mt-5 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setCloseDayOpen(false)}
              className="dl-btn-ghost rounded-full px-4 py-2 text-[13px] font-medium cursor-pointer"
            >
              Not yet
            </button>
            <button
              type="button"
              onClick={saveAndClose}
              className="dl-btn-primary rounded-full px-5 py-2 text-[13px] font-semibold cursor-pointer"
            >
              Save &amp; rest
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const AMBIENT_ALERTS = [
  { Icon: Footprints, tone: "#0e9f6e", title: "Steps synced", body: "+184 steps from your walk" },
  { Icon: HeartHandshake, tone: "#e5486a", title: "Kiki ticked a chore", body: "Dishes done. One less for tonight." },
  { Icon: Droplets, tone: "#1d8fe1", title: "Time for a glass", body: "Last one was 1h 40m ago" },
  { Icon: Coffee, tone: "#f5a700", title: "Coffee logged", body: "$4.20 · $37.80 left today" },
  { Icon: Leaf, tone: "#0e9f6e", title: "Fernanda is thirsty", body: "Water her before 6 pm" },
  { Icon: Sparkles, tone: "#7c5cff", title: "Focus streak", body: "3 days in a row with 2+ sessions" },
];

export function LiveToast() {
  const { toast, dismissToast } = usePlanner();
  const [ambientIdx, setAmbientIdx] = useState(-1);

  useEffect(() => {
    let hideTimer: ReturnType<typeof setTimeout> | undefined;
    let count = 0;
    const trigger = () => {
      setAmbientIdx(count % AMBIENT_ALERTS.length);
      count += 1;
      hideTimer = setTimeout(() => setAmbientIdx(-1), 5200);
    };
    const initialTimer = setTimeout(trigger, 4000);
    const interval = setInterval(trigger, 16000);
    return () => {
      clearTimeout(initialTimer);
      clearTimeout(hideTimer);
      clearInterval(interval);
    };
  }, []);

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
        onDismiss: dismissToast,
      }
    : ambientIdx >= 0
    ? {
        key: `ambient-${ambientIdx}`,
        ...AMBIENT_ALERTS[ambientIdx],
        onDismiss: () => setAmbientIdx(-1),
      }
    : null;

  return (
    <div
      className="pointer-events-none fixed bottom-[148px] left-4 z-30 md:bottom-6 md:left-28"
      aria-live="polite"
    >
      <AnimatePresence mode="wait">
        {active && (
          <motion.div
            key={active.key}
            initial={{ opacity: 0, y: 24, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 320, damping: 26 }}
            onClick={active.onDismiss}
            className="pointer-events-auto flex w-[290px] cursor-pointer items-center gap-3 rounded-2xl bg-[var(--dl-surface)]/95 p-3 backdrop-blur-xl border border-[var(--dl-line)]/60"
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
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
