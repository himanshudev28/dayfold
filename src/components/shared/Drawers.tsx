"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AnimatePresence,
  MotionConfig,
  Reorder,
  animate,
  motion,
  useDragControls,
  useReducedMotion,
} from "framer-motion";
import {
  CalendarClock,
  Check,
  CircleCheck,
  Clock,
  Flag,
  GripVertical,
  Link2,
  MapPin,
  Minus,
  Pencil,
  Plus,
  Star,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-react";
import { finishedDay } from "@/lib/books/model";
import { removePagesRead } from "@/lib/planner-docs";
import { coverTone, editBook } from "@/lib/library/details";
import { markOf, turnTo } from "@/lib/library/pages";
import { BookDetailsForm } from "@/components/library/BookDetailsForm";
import { CoverArt } from "@/components/library/CoverArt";
import { dayBlocks, removeBlock, renameLinked, restoreBlock, taskIdOf } from "@/lib/plan/link";
import { addDays, diffDays, formatDayMonth, fromKey, isDateKey, weekdayIndex } from "@/lib/dates";
import { newId, usePlanner } from "@/lib/store";
import { useNow } from "@/lib/useNow";
import { BookItem, GoalItem, ScheduleBlock, ToneKey } from "@/lib/types";
import type { GoalExtras, SavingsJar } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { jarOfGoal, jarPercent, setGoalJar } from "@/lib/plans/goalJar";
import { triggerBurst } from "./ConfettiBurst";
import { BookFile } from "@/components/books/BookFile";
import { useLocalFile } from "@/components/books/useLocalFile";

/* ===========================
   SHARED CARD KIT
   Used by the drawers and by the Health, Money, Family, Library and Journal views.
   =========================== */

/** Light → dark stops the live demo uses for each tone. */
export const TONE_STOPS: Record<ToneKey, [string, string]> = {
  blue: ["#4f6bff", "#2f45d6"],
  violet: ["#9a7dff", "#6a4ae8"],
  coral: ["#ff8fa6", "#e5486a"],
  green: ["#2fd39a", "#0e9f6e"],
  sky: ["#5ec8ff", "#1d8fe1"],
  sun: ["#ffd25e", "#f5a700"],
  pink: ["#ff9ccf", "#e0559b"],
  ink: ["#3a4370", "#0e1530"],
};

export const toneGradient = (tone: ToneKey, angle = 150) =>
  `linear-gradient(${angle}deg, ${TONE_STOPS[tone][0]} 0%, ${TONE_STOPS[tone][1]} 100%)`;

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

/** Page column of the five views. Movement follows the visitor's reduced-motion setting. */
export function ViewRoot({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <div className="mx-auto max-w-[1132px] space-y-5">{children}</div>
    </MotionConfig>
  );
}

/** Number that rolls to its new value whenever it changes. */
export function CountUp({
  value,
  format = (n: number) => String(Math.round(n)),
}: {
  value: number;
  format?: (n: number) => string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const from = useRef(0);
  const reduced = useReducedMotion();
  const formatRef = useRef(format);
  formatRef.current = format;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduced) {
      from.current = value;
      el.textContent = formatRef.current(value);
      return;
    }
    const controls = animate(from.current, value, {
      duration: 0.8,
      ease: EASE_OUT,
      onUpdate: (v) => {
        from.current = v;
        el.textContent = formatRef.current(v);
      },
    });
    return () => controls.stop();
  }, [value, reduced]);

  return (
    <span ref={ref} suppressHydrationWarning>
      {format(value)}
    </span>
  );
}

/** Page title block: eyebrow, word-by-word headline, intro line and an optional right-hand widget. */
export function PageHead({
  eyebrow,
  title,
  intro,
  children,
}: {
  eyebrow: string;
  title: string;
  intro: string;
  children?: React.ReactNode;
}) {
  const reduced = useReducedMotion();
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4 pt-2 sm:pt-4">
      <div className="min-w-0">
        <p className="dl-eyebrow">{eyebrow}</p>
        <h1 className="dl-display mt-1 text-[40px] leading-[1.02] sm:text-[52px]" aria-label={title}>
          {title.split(" ").map((word, i) => (
            <React.Fragment key={`${word}-${i}`}>
              {i > 0 && " "}
              <span aria-hidden="true" className="inline-block overflow-hidden pb-[0.08em] align-bottom">
                <motion.span
                  className="inline-block"
                  initial={reduced ? false : { y: "110%" }}
                  animate={{ y: 0 }}
                  transition={{ duration: 0.7, delay: 0.05 + i * 0.06, ease: EASE_OUT }}
                >
                  {word}
                </motion.span>
              </span>
            </React.Fragment>
          ))}
        </h1>
        <p className="mt-2 max-w-[560px] text-[14.5px] text-[var(--dl-ink-2)]">{intro}</p>
      </div>
      {children}
    </div>
  );
}

/** Icon tile + serif title + one-line subtitle, with an optional right slot. */
export function CardHead({
  icon: Icon,
  tone,
  title,
  sub,
  right,
  className = "mb-5",
}: {
  icon: LucideIcon;
  tone: ToneKey;
  title: string;
  sub: React.ReactNode;
  right?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex items-start gap-3 ${className}`}>
      <span
        className="dl-wiggle flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px]"
        style={{ background: `var(--dl-soft-${tone})`, color: `var(--dl-tone-${tone})` }}
      >
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="dl-display truncate text-[22px] leading-[1.1] text-[var(--dl-ink)]">{title}</h2>
        <p className="mt-0.5 truncate text-[13px] text-[var(--dl-ink-2)]">{sub}</p>
      </div>
      {right && <div className="flex shrink-0 items-center gap-2">{right}</div>}
    </div>
  );
}

/** Filled number tile with a tone dot. */
export function StatTile({
  tone,
  label,
  value,
  sub,
}: {
  tone: ToneKey;
  label: string;
  value: React.ReactNode;
  sub?: string;
}) {
  return (
    <div className="min-w-0 rounded-2xl bg-[var(--dl-surface-2)] p-3.5">
      <p className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--dl-ink-3)]">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: `var(--dl-tone-${tone})` }} />
        {label}
      </p>
      <p className="dl-display mt-1 text-[26px] leading-none text-[var(--dl-ink)] tabular-nums">{value}</p>
      {sub && <p className="mt-1 truncate text-[11.5px] text-[var(--dl-ink-3)]">{sub}</p>}
    </div>
  );
}

export const CARD = "dl-card flex h-full min-w-0 flex-col p-5 sm:p-6";

/* ===========================
   DRAWER SHELL
   =========================== */
export function DrawerShell({
  open,
  label,
  width,
  inset = true,
  onClose,
  children,
}: {
  open: boolean;
  label: string;
  width: number;
  /** Floating rounded panel (block, goal) or flush to the window edge (book). */
  inset?: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const { state } = usePlanner();
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    // The form's first field, or else the panel itself
    (panelRef.current?.querySelector<HTMLElement>("[data-autofocus]") ?? panelRef.current)?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      // A dialog opened over the drawer has the keyboard to itself
      const modal = (e.target as Element | null)?.closest?.("[aria-modal=true]");
      if (modal && !panelRef.current?.contains(modal) && !modal.contains(panelRef.current)) return;
      if (e.key === "Escape") {
        closeRef.current();
        return;
      }
      const el = e.target as HTMLElement | null;
      const typing = !!el?.closest?.("input, textarea, select, [contenteditable=true]");
      const key = e.key.toLowerCase();
      const command = e.metaKey || e.ctrlKey;
      if ((command && key === "k") || (!command && !typing && key === "n")) {
        // The planner's own shortcuts would open a window hidden behind this drawer
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const panel = panelRef.current;
      if (e.key !== "Tab" || !panel) return;
      const stops = [
        ...panel.querySelectorAll<HTMLElement>("button, input, textarea, select, a[href], [tabindex='0']"),
      ].filter((x) => !x.matches(":disabled") && x.tabIndex >= 0 && x.offsetParent !== null);
      if (!stops.length) return;
      const first = stops[0];
      const last = stops[stops.length - 1];
      const at = document.activeElement;
      const outside = !panel.contains(at) || at === panel;
      if (e.shiftKey ? outside || at === first : at === last || !panel.contains(at)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    // Capture phase, so this runs before the planner's listener on the same window
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      opener?.focus?.({ preventScroll: true });
    };
  }, [open]);

  if (!mounted) return null;

  return createPortal(
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {open && (
          <motion.div
            key="drawer"
            data-theme={state.theme}
            className={`dl fixed inset-0 z-[100] flex justify-end ${inset ? "backdrop-blur-[2px]" : ""}`}
            style={{ backgroundColor: inset ? "rgba(14,21,48,0.4)" : "rgba(14,21,48,0.3)" }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) onClose();
            }}
          >
            <motion.aside
              ref={panelRef}
              tabIndex={-1}
              role="dialog"
              aria-modal="true"
              aria-label={label}
              className={`relative flex h-full w-full flex-col overflow-y-auto bg-white shadow-2xl outline-none ${
                inset
                  ? "pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] sm:m-3 sm:h-[calc(100%-24px)] sm:rounded-[28px]"
                  : "pt-[calc(24px+env(safe-area-inset-top))] pr-[calc(24px+env(safe-area-inset-right))] pb-[calc(24px+env(safe-area-inset-bottom))] pl-6"
              }`}
              style={{ maxWidth: width }}
              initial={reduced ? false : { x: 60, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: 60, opacity: 0 }}
              transition={{ type: "spring", stiffness: 320, damping: 32 }}
            >
              {children}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>,
    document.body
  );
}

function formatMin(m: number) {
  const clamped = ((m % 1440) + 1440) % 1440;
  return `${String(Math.floor(clamped / 60)).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}`;
}

/** An end at midnight reads as the end of this day, not the start of it. */
const formatEnd = (m: number) => (m === 24 * 60 ? "24:00" : formatMin(m));

function formatSpan(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return [h > 0 ? `${h}h` : "", m > 0 ? `${m}m` : ""].filter(Boolean).join(" ") || "0m";
}

/* ===========================
   1. BLOCK DETAIL DRAWER
   =========================== */
const BLOCK_TONES: ToneKey[] = ["blue", "violet", "coral", "green", "sun", "sky", "pink", "ink"];

export function BlockDetailDrawer({
  block,
  onClose,
}: {
  block: ScheduleBlock | null;
  onClose: () => void;
}) {
  const { state } = usePlanner();
  // A planned block is named by its task
  const title = (block && dayBlocks(state).find((b) => b.id === block.id)?.title) ?? block?.title;
  return (
    <DrawerShell open={!!block} label={title ?? "Block"} width={440} onClose={onClose}>
      {block && <BlockDrawerBody key={block.id} block={block} onClose={onClose} />}
    </DrawerShell>
  );
}

function TimeStepper({
  label,
  name,
  value,
  onStep,
}: {
  label: string;
  name: string;
  value: string;
  onStep: (delta: number) => void;
}) {
  const btn =
    "flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[var(--dl-surface-2)] transition-colors hover:bg-[var(--dl-line)]";
  return (
    <div className="rounded-2xl border p-3" style={{ borderColor: "var(--dl-line)" }}>
      <p className="dl-eyebrow">{label}</p>
      <div className="mt-1.5 flex items-center justify-between">
        <button type="button" className={btn} aria-label={`${name} 15 minutes earlier`} onClick={() => onStep(-15)}>
          <Minus className="h-3.5 w-3.5" />
        </button>
        <span className="dl-display text-[24px] tabular-nums">{value}</span>
        <button type="button" className={btn} aria-label={`${name} 15 minutes later`} onClick={() => onStep(15)}>
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

function BlockDrawerBody({ block, onClose }: { block: ScheduleBlock; onClose: () => void }) {
  const { state, updateBlock, toggleTask, change, showToast } = usePlanner();
  const now = useNow(60 * 1000);
  const [stepDraft, setStepDraft] = useState("");

  // Title and tick of a planned block are its task's, and its own `done` is never read or written
  const taskId = taskIdOf(block.id);
  const stored = state.blocks.find((b) => b.id === block.id) || block;
  const live =
    dayBlocks(state).find((b) => b.id === block.id) ?? (taskId === null ? stored : { ...stored, done: false });
  // Saved when the field is left: a task is never renamed to half a word or to nothing
  const taskTitle = useNameDraft(live.title, (text) => {
    if (taskId !== null) change((s) => renameLinked(s, taskId, text));
  });
  const remove = () => {
    onClose();
    const gone = removeBlock(state, live.id);
    if (!gone) return;
    change((s) => removeBlock(s, live.id)?.state ?? null);
    showToast({
      title: "Block removed",
      subtitle: live.title,
      tone: "coral",
      icon: "check",
      action: { label: "Undo", run: () => change((s) => restoreBlock(s, gone.removed)) },
    });
  };
  const checklist = live.checklist || [];
  const endMin = live.startMin + live.durationMin;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const untilStart = live.startMin - nowMin;
  const status = live.done
    ? "Done"
    : untilStart > 0
      ? `In ${formatSpan(untilStart)}`
      : nowMin < endMin
        ? "Happening now"
        : "Earlier today";

  const saveChecklist = (next: typeof checklist) =>
    updateBlock(live.id, {
      checklist: next,
      subtasksDone: next.filter((s) => s.done).length,
      subtasksTotal: next.length,
    });

  return (
    <>
      <div
        className="relative shrink-0 overflow-hidden px-6 pt-6 pb-5 text-white"
        style={{ background: toneGradient(live.tone) }}
      >
        <span className="pointer-events-none absolute -top-10 -right-10 h-36 w-36 rounded-full bg-white/15" />
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="absolute top-4 right-4 z-10 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/20 transition-colors hover:bg-white/30"
        >
          <X className="h-4 w-4" />
        </button>
        <p className="text-[11.5px] font-semibold tracking-[0.14em] text-white/80 uppercase">{status}</p>
        <input
          aria-label="Title"
          value={taskId === null ? live.title : taskTitle.value}
          placeholder="Untitled block"
          onChange={(e) =>
            taskId === null ? updateBlock(live.id, { title: e.target.value }) : taskTitle.type(e.target.value)
          }
          onBlur={taskTitle.save}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) taskTitle.save();
          }}
          className="dl-display relative mt-1 w-full bg-transparent pr-10 text-[30px] leading-tight text-white outline-none placeholder:text-white/60"
        />
        <p className="mt-1 flex items-center gap-1.5 text-[13.5px] text-white/85">
          <Clock className="h-3.5 w-3.5" />
          {formatMin(live.startMin)}–{formatEnd(endMin)} · {formatSpan(live.durationMin)}
        </p>
      </div>

      <div className="flex flex-1 flex-col gap-5 p-6">
        <div className="grid grid-cols-2 gap-3">
          <TimeStepper
            label="Starts"
            name="start"
            value={formatMin(live.startMin)}
            onStep={(d) =>
              updateBlock(live.id, { startMin: Math.max(0, Math.min(24 * 60 - live.durationMin, live.startMin + d)) })
            }
          />
          <TimeStepper
            label="Ends"
            name="end"
            value={formatEnd(endMin)}
            onStep={(d) =>
              updateBlock(live.id, {
                durationMin: Math.max(15, Math.min(240, 24 * 60 - live.startMin, live.durationMin + d)),
              })
            }
          />
        </div>

        <label className="block">
          <span className="dl-eyebrow">Where</span>
          <span className="relative mt-1.5 block">
            <MapPin className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--dl-ink-3)]" />
            <input
              className="dl-input h-10 w-full !pl-9"
              placeholder="Add a place or a link"
              value={live.location || ""}
              onChange={(e) => updateBlock(live.id, { location: e.target.value, subtitle: e.target.value })}
            />
          </span>
        </label>

        <label className="block">
          <span className="dl-eyebrow">Notes</span>
          <textarea
            className="dl-input mt-1.5 min-h-[92px] w-full !resize-none py-2.5"
            placeholder="What matters for this block?"
            value={live.notes || ""}
            onChange={(e) => updateBlock(live.id, { notes: e.target.value })}
          />
        </label>

        <div>
          <div className="flex items-center justify-between">
            <span className="dl-eyebrow">Checklist</span>
            {checklist.length > 0 && (
              <span className="text-[12px] font-semibold text-[var(--dl-ink-3)] tabular-nums">
                {checklist.filter((s) => s.done).length}/{checklist.length}
              </span>
            )}
          </div>
          <div className="mt-1.5 divide-y divide-[var(--dl-line)]">
            <AnimatePresence initial={false}>
              {checklist.map((item) => (
                <motion.div
                  key={item.id}
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="group flex items-center gap-3 overflow-hidden py-2"
                >
                  <button
                    type="button"
                    className="dl-check"
                    data-on={item.done}
                    aria-label={`${item.done ? "Mark not done" : "Mark done"}: ${item.text}`}
                    onClick={(e) => {
                      saveChecklist(checklist.map((s) => (s.id === item.id ? { ...s, done: !s.done } : s)));
                      if (!item.done) triggerBurst(e, "Step done!", 720);
                    }}
                  >
                    {item.done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                  </button>
                  <span
                    className={`min-w-0 flex-1 text-[14px] ${
                      item.done ? "text-[var(--dl-ink-3)] line-through" : "font-medium"
                    }`}
                  >
                    {item.text}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${item.text}`}
                    onClick={() => saveChecklist(checklist.filter((s) => s.id !== item.id))}
                    className="cursor-pointer text-[var(--dl-ink-3)] opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 pointer-coarse:opacity-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const text = stepDraft.trim();
              if (!text) return;
              saveChecklist([...checklist, { id: newId("cl"), text, done: false }]);
              setStepDraft("");
            }}
          >
            <input
              className="dl-input h-9 min-w-0 flex-1"
              placeholder="Add a step…"
              aria-label="New step"
              value={stepDraft}
              onChange={(e) => setStepDraft(e.target.value)}
            />
            <button type="submit" className="dl-btn dl-btn-ghost h-9 px-3" disabled={!stepDraft.trim()}>
              Add
            </button>
          </form>
        </div>

        <div>
          <span className="dl-eyebrow">Colour</span>
          <div className="mt-2 flex gap-2">
            {BLOCK_TONES.map((t) => (
              <button
                key={t}
                type="button"
                aria-label={t}
                aria-pressed={live.tone === t}
                onClick={() => updateBlock(live.id, { tone: t })}
                className="h-7 w-7 cursor-pointer rounded-full transition-transform hover:scale-110"
                style={{
                  background: toneGradient(t),
                  outline: live.tone === t ? `2px solid var(--dl-tone-${t})` : undefined,
                  outlineOffset: 2,
                }}
              />
            ))}
          </div>
        </div>

        <div className="mt-auto flex gap-2 pt-2">
          <button
            type="button"
            onClick={(e) => {
              if (taskId === null) updateBlock(live.id, { done: !live.done });
              else toggleTask(taskId);
              if (!live.done) triggerBurst(e, "Block done!", 780);
            }}
            className="dl-btn dl-btn-primary flex-1"
            style={live.done ? { background: "var(--dl-slate)", color: "var(--dl-on-tone)" } : { background: "#0e9f6e" }}
          >
            <CircleCheck className="h-4 w-4" />
            {live.done ? "Mark not done" : "Mark done"}
          </button>
          <button
            type="button"
            aria-label="Delete block"
            onClick={remove}
            className="dl-btn dl-btn-ghost w-[44px] !px-0 hover:!text-[var(--dl-coral)]"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
    </>
  );
}

/* ===========================
   2. GOAL DETAIL DRAWER
   =========================== */

const GOAL_HABITS: Record<string, string[]> = {
  goal1: ["Move", "Sleep by 11"],
  goal2: ["Journal"],
  goal4: ["Read"],
};

/** Month index (0 = Jan) in which each ticked milestone landed; later ones count as this month. */
const TICK_MONTHS = [3, 5, 10];
const MONTH_LETTERS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];

export function GoalDetailDrawer({
  goal,
  onClose,
}: {
  goal: GoalItem | null;
  onClose: () => void;
}) {
  const { state, setEditing, deleteOwn } = usePlanner();
  // It may have been renamed since it was opened
  const title = state.goals.find((g) => g.id === goal?.id)?.title ?? goal?.title;
  return (
    <DrawerShell open={!!goal} label={title ?? "Goal"} width={480} onClose={onClose}>
      {goal && <GoalDrawerBody key={goal.id} goal={goal} onEdit={() => { onClose(); setEditing({ kind: "goal", id: goal.id }); }} onDelete={() => { onClose(); deleteOwn("goal", goal.id); }} />}
      {goal && (
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="absolute top-4 right-4 z-10 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/20 text-white transition-colors hover:!bg-white/30"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </DrawerShell>
  );
}

/** Saved when the field is left, not letter by letter, so a half-typed or emptied name is never stored. */
function useNameDraft(stored: string, commit: (text: string) => void) {
  const [draft, setDraft] = useState<string | null>(null);
  const typed = useRef<string | null>(null);
  const latest = useRef({ stored, commit });
  latest.current = { stored, commit };
  const [actions] = useState(() => ({
    type: (text: string) => {
      typed.current = text;
      setDraft(text);
    },
    save: () => {
      const text = typed.current?.trim();
      typed.current = null;
      setDraft(null);
      if (text && text !== latest.current.stored) latest.current.commit(text);
    },
  }));
  // A drawer that goes away with the field still focused saves it too
  useEffect(() => actions.save, [actions]);
  return { value: draft ?? stored, ...actions };
}

/** One milestone: tick, drag by its grip (mouse or touch), arrow keys on the grip, remove. */
function MilestoneRow({
  milestone: m,
  onToggle,
  onRemove,
  onStep,
  onRename,
}: {
  milestone: GoalItem["milestones"][number];
  onRename: (text: string) => void;
  onToggle: (e: React.MouseEvent) => void;
  onRemove: () => void;
  onStep: (step: -1 | 1) => void;
}) {
  const controls = useDragControls();
  const name = useNameDraft(m.text, onRename);
  return (
    <Reorder.Item
      as="div"
      value={m.id}
      dragListener={false}
      dragControls={controls}
      whileDrag={{ opacity: 0.55 }}
      transition={{ type: "spring", stiffness: 420, damping: 34 }}
      className="group relative flex items-center gap-3 rounded-xl py-1.5 pr-1 pl-2"
    >
      <button
        type="button"
        className="dl-check relative z-[1]"
        style={{ borderRadius: 999 }}
        data-on={m.done}
        aria-label={`${m.done ? "Mark not done" : "Mark done"}: ${m.text}`}
        onClick={onToggle}
      >
        {m.done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
      </button>
      <input
        aria-label={`Milestone: ${m.text}`}
        value={name.value}
        maxLength={160}
        autoComplete="off"
        onChange={(e) => name.type(e.target.value)}
        onBlur={name.save}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        className={`min-w-0 flex-1 rounded-md bg-transparent px-1 py-0.5 text-[14px] font-medium outline-none transition-colors focus:bg-[var(--dl-surface-2)] focus-visible:ring-2 focus-visible:ring-[var(--dl-primary)] ${
          m.done ? "text-[var(--dl-ink-3)] line-through" : ""
        }`}
      />
      <span
        role="button"
        tabIndex={0}
        aria-label={`Reorder ${m.text}. Use the up and down arrow keys`}
        onPointerDown={(e) => {
          e.preventDefault();
          controls.start(e);
        }}
        onKeyDown={(e) => {
          if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
          e.preventDefault();
          onStep(e.key === "ArrowUp" ? -1 : 1);
        }}
        className="cursor-grab touch-none text-[var(--dl-ink-3)] opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 active:cursor-grabbing pointer-coarse:opacity-100"
      >
        <GripVertical className="h-4 w-4" />
      </span>
      <button
        type="button"
        aria-label={`Remove milestone ${m.text}`}
        onClick={onRemove}
        className="cursor-pointer text-[var(--dl-ink-3)] opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 pointer-coarse:opacity-100"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </Reorder.Item>
  );
}

/** A one-line name that wraps when it is long: a hidden copy of the text gives the field its height. */
function GrowingName({
  value,
  fresh,
  onChange,
  onBlur,
}: {
  value: string;
  fresh: boolean;
  onChange: (text: string) => void;
  onBlur: () => void;
}) {
  return (
    <span className="grid">
      <span aria-hidden="true" className="invisible [grid-area:1/1] [overflow-wrap:anywhere] whitespace-pre-wrap">
        {value}{" "}
      </span>
      <textarea
        rows={1}
        aria-label="Goal name"
        data-autofocus={fresh ? true : undefined}
        onFocus={(e) => {
          if (fresh) e.currentTarget.select();
        }}
        value={value}
        maxLength={80}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value.replace(/\n/g, " "))}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          e.currentTarget.blur();
        }}
        onBlur={onBlur}
        className="dl-display resize-none overflow-hidden rounded-lg bg-transparent text-white outline-none [grid-area:1/1] [overflow-wrap:anywhere] focus:bg-white/15"
      />
    </span>
  );
}

/** Which savings jar the goal follows, and how full that jar is. A deleted jar reads as none. */
function SavingsGoal({
  goal,
  jars,
  jar,
  onPick,
}: {
  goal: GoalItem;
  jars: SavingsJar[];
  jar: SavingsJar | undefined;
  onPick: (jarId: string) => void;
}) {
  const pct = jar ? jarPercent(jar) : 0;
  return (
    <section>
      <label className="block">
        <span className="dl-eyebrow">Savings goal</span>
        <select className="dl-input mt-2 cursor-pointer pointer-coarse:!h-11" value={jar?.id ?? ""} onChange={(e) => onPick(e.target.value)}>
          <option value="">Not about saving</option>
          {jars.map((j) => (
            <option key={j.id} value={j.id}>
              Follow {j.name}
            </option>
          ))}
        </select>
      </label>
      {jar ? (
        <div className="mt-3">
          <p className="flex items-baseline justify-between gap-3 text-[13px] font-semibold tabular-nums">
            <span>
              {formatMoney(jar.saved)} of {formatMoney(jar.target)}
            </span>
            <span className="text-[var(--dl-ink-3)]">{pct}%</span>
          </p>
          <div
            role="progressbar"
            aria-label={`${jar.name}, saved for ${goal.title}`}
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--dl-track)]"
          >
            <div className="h-full rounded-full" style={{ width: `${pct}%`, background: `var(--dl-tone-${goal.tone})` }} />
          </div>
        </div>
      ) : (
        !jars.length && <p className="mt-1.5 text-[12px] text-[var(--dl-ink-3)]">Add a savings jar in Money to follow it here.</p>
      )}
    </section>
  );
}

function GoalDrawerBody({ goal, onEdit, onDelete }: { goal: GoalItem; onEdit: () => void; onDelete: () => void }) {
  const { state, demo, todayKey, saveGoalExtras, toggleMilestone, addMilestone, deleteMilestone, toggleHabitToday, renameGoal, renameMilestone, change } =
    usePlanner();
  const [draft, setDraft] = useState("");
  // The reason while it is being typed
  const [whyDraft, setWhyDraft] = useState<string | null>(null);
  const extras: GoalExtras = {
    // The demo's goals are half a year out; one's own has no day until it is picked
    target: demo ? addDays(todayKey, 180) : "",
    notes: "",
    order: [],
    habitIds: null,
    ...state.goalExtras[goal.id],
  };
  const patch = (p: Partial<GoalExtras>) => {
    // Extras of a goal that is not there would be saved under a key nothing can use
    if (state.goals.some((g) => g.id === goal.id)) saveGoalExtras(goal.id, { ...extras, ...p });
  };
  const todayIdx = weekdayIndex(todayKey);
  const thisMonth = fromKey(todayKey).getMonth();

  const live = state.goals.find((g) => g.id === goal.id) || goal;
  const name = useNameDraft(live.title, (title) => renameGoal(live.id, { title }));
  const rank = (id: string) => {
    const i = extras.order.indexOf(id);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  const milestones = [...live.milestones].sort((a, b) => rank(a.id) - rank(b.id));
  const total = milestones.length;
  const done = milestones.filter((m) => m.done).length;
  const frac = done / Math.max(1, total);
  const nextStep = milestones.find((m) => !m.done)?.text ?? "All done";

  const daysLeft = isDateKey(extras.target) ? diffDays(todayKey, extras.target) : null;

  const tone = `var(--dl-tone-${live.tone})`;
  const soft = `var(--dl-soft-${live.tone})`;

  const chart = MONTH_LETTERS.map((_, i) => {
    const ticked = Array.from({ length: done }).filter(
      (__, k) => Math.min(TICK_MONTHS[k] ?? thisMonth, thisMonth) <= i,
    ).length;
    return { x: 16 + i * (328 / 11), y: 102 - (ticked / Math.max(1, total)) * 84 };
  });
  // The line stops at the current month
  const sofar = chart.slice(0, thisMonth + 1);
  const linePath = sofar.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join(" ");

  const linked =
    extras.habitIds ??
    state.habits.filter((h) => demo && (GOAL_HABITS[live.id] ?? []).includes(h.name)).map((h) => h.id);
  const linkedHabits = state.habits.filter((h) => linked.includes(h.id));
  const habitTone = (t: ToneKey) => (t === "ink" ? "var(--dl-slate)" : `var(--dl-tone-${t})`);

  const moveBefore = (id: string, overId: string) => {
    if (id === overId) return;
    const ids = milestones.map((m) => m.id);
    const from = ids.indexOf(id);
    const to = ids.indexOf(overId);
    if (from < 0 || to < 0) return;
    ids.splice(from, 1);
    ids.splice(to, 0, id);
    patch({ order: ids });
  };

  return (
    <>
      <div
        className="relative shrink-0 overflow-hidden px-6 pt-6 pb-6 text-white"
        style={{ background: toneGradient(live.tone) }}
      >
        <span className="pointer-events-none absolute -top-12 -left-10 h-40 w-40 rounded-full bg-white/10" />
        <p className="relative flex items-center gap-1.5 text-[11.5px] font-semibold tracking-[0.14em] text-white/80 uppercase">
          <Flag className="h-3.5 w-3.5" />
          Goal
        </p>
        <div className="relative mt-2 flex items-center gap-4">
          <div className="min-w-0 flex-1">
            <h2 className="dl-display text-[30px] leading-tight text-white">
              <GrowingName
                value={name.value}
                // A goal just made is named straight away
                fresh={live.title === "New goal"}
                onChange={name.type}
                onBlur={name.save}
              />
            </h2>
            <input
              aria-label="Why it matters"
              placeholder="Why it matters"
              value={whyDraft ?? live.tagline}
              maxLength={160}
              autoComplete="off"
              onChange={(e) => {
                setWhyDraft(e.target.value);
                renameGoal(live.id, { tagline: e.target.value.trim() });
              }}
              onBlur={() => setWhyDraft(null)}
              className="mt-0.5 w-full rounded-md bg-transparent text-[14px] text-white/85 outline-none placeholder:text-white/60 focus:bg-white/15"
            />
            {live.id && (
              <button
                type="button"
                onClick={onEdit}
                className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-[12.5px] font-semibold text-white transition-colors hover:bg-white/30"
              >
                <Pencil className="h-3 w-3" />
                Edit goal
              </button>
            )}
          </div>
          <div className="relative mr-8 shrink-0">
            <svg width="84" height="84" className="-rotate-90" aria-hidden="true">
              <circle cx="42" cy="42" r="34" fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="7" />
              <motion.circle
                cx="42"
                cy="42"
                r="34"
                fill="none"
                stroke="#fff"
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 34}
                initial={{ strokeDashoffset: 2 * Math.PI * 34 }}
                animate={{ strokeDashoffset: 2 * Math.PI * 34 * (1 - frac) }}
                transition={{ duration: 0.9, ease: EASE_OUT }}
              />
            </svg>
            <span className="dl-display absolute inset-0 flex items-center justify-center text-[22px]">
              {Math.round(frac * 100)}%
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-6 p-6">
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-2xl bg-[var(--dl-surface-2)] p-3">
            <p className="text-[11.5px] font-semibold text-[var(--dl-ink-3)]">Next step</p>
            <p className="mt-1 line-clamp-2 text-[13px] leading-snug font-semibold">{nextStep}</p>
          </div>
          <label className="min-w-0 rounded-2xl bg-[var(--dl-surface-2)] p-3">
            <span className="flex items-center gap-1 text-[11.5px] font-semibold text-[var(--dl-ink-3)]">
              <CalendarClock className="h-3 w-3" />
              Target
            </span>
            <input
              type="date"
              aria-label="Target date"
              className="mt-1 w-full min-w-0 bg-transparent text-[13px] font-semibold outline-none"
              value={extras.target}
              onChange={(e) => patch({ target: e.target.value })}
            />
            <span className="block text-[11.5px] text-[var(--dl-ink-3)]">
              {daysLeft === null ? "Pick a date" : daysLeft >= 0 ? `${daysLeft} days left` : `${-daysLeft} days over`}
            </span>
          </label>
          <div className="rounded-2xl bg-[var(--dl-surface-2)] p-3">
            <p className="text-[11.5px] font-semibold text-[var(--dl-ink-3)]">Pace</p>
            <p className="dl-display mt-1 text-[22px] leading-none">
              {total > done && daysLeft !== null && daysLeft > 0 ? `${Math.round(daysLeft / (total - done))}d` : "—"}
            </p>
            <p className="text-[11.5px] text-[var(--dl-ink-3)]">per milestone</p>
          </div>
        </div>

        <section>
          <div className="flex items-center justify-between">
            <p className="dl-eyebrow">Milestones</p>
            <span className="text-[12px] text-[var(--dl-ink-3)]">drag to reorder</span>
          </div>
          <div className="relative mt-2">
            {total > 1 && (
              <>
                <span className="absolute top-4 bottom-4 left-[17px] w-[2px] bg-[var(--dl-line)]" />
                <span
                  className="absolute top-4 left-[17px] w-[2px] origin-top transition-[height] duration-500"
                  style={{ background: tone, height: `max(0px, calc(${frac * 100}% - 16px))` }}
                />
              </>
            )}
            <Reorder.Group
              as="div"
              axis="y"
              values={milestones.map((m) => m.id)}
              onReorder={(ids: string[]) => patch({ order: ids })}
            >
              {milestones.map((m, i) => (
                <MilestoneRow
                  key={m.id}
                  milestone={m}
                  onToggle={(e) => {
                    toggleMilestone(live.id, m.id);
                    if (!m.done) triggerBurst(e, "Milestone!", 740);
                  }}
                  onRemove={() => deleteMilestone(live.id, m.id)}
                  onRename={(text) => renameMilestone(live.id, m.id, text)}
                  onStep={(step) => {
                    const over = milestones[i + step];
                    if (over) moveBefore(m.id, over.id);
                  }}
                />
              ))}
            </Reorder.Group>
          </div>
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!draft.trim()) return;
              addMilestone(live.id, draft.trim());
              setDraft("");
            }}
          >
            <input
              className="dl-input h-9 min-w-0 flex-1"
              placeholder="Add a milestone…"
              aria-label="New milestone"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button type="submit" className="dl-btn dl-btn-ghost h-9 px-3" disabled={!draft.trim()}>
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </form>
        </section>

        <section>
          <p className="dl-eyebrow">{demo ? "Progress this year" : "Progress"}</p>
          {/* The day a milestone was ticked is not stored, so only the demo has a year to draw */}
          {demo ? (
            <div className="mt-2 rounded-2xl border p-2" style={{ borderColor: "var(--dl-line)" }}>
              <svg viewBox="0 0 360 120" className="h-[120px] w-full" role="img" aria-label="Milestones over the year">
                <line x1="16" x2="344" y1="102" y2="102" stroke="var(--dl-track)" />
                <line x1="16" x2="344" y1="60" y2="60" stroke="var(--dl-track)" strokeDasharray="3 4" />
                <line x1="16" x2="344" y1="18" y2="18" stroke="var(--dl-track)" strokeDasharray="3 4" />
                <motion.path
                  d={`${linePath} L${chart[thisMonth].x} 102 L16 102 Z`}
                  fill={soft}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.3, duration: 0.5 }}
                />
                <motion.path
                  d={linePath}
                  fill="none"
                  stroke={tone}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 1, ease: EASE_OUT }}
                />
                {sofar.map((p, i) => (
                  <circle
                    key={i}
                    cx={p.x}
                    cy={p.y}
                    r={i === thisMonth ? 4.5 : 2.5}
                    fill={i === thisMonth ? tone : "var(--dl-surface)"}
                    stroke={tone}
                    strokeWidth="2"
                  />
                ))}
                {MONTH_LETTERS.map((l, i) => (
                  <text key={i} x={chart[i].x} y="118" textAnchor="middle" fontSize="10" fill="var(--dl-ink-3)">
                    {l}
                  </text>
                ))}
              </svg>
            </div>
          ) : (
            <p className="mt-2 text-[13.5px] font-medium text-[var(--dl-ink-2)] tabular-nums">
              {total ? `${done} of ${total} milestones done` : "No milestones yet"}
            </p>
          )}
        </section>

        <section>
          <div className="flex items-center justify-between">
            <p className="dl-eyebrow">Habits that feed it</p>
            <span className="flex items-center gap-1 text-[12px] text-[var(--dl-ink-3)]">
              <Link2 className="h-3 w-3" />
              tap to link
            </span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {state.habits.map((h) => {
              const on = linked.includes(h.id);
              return (
                <button
                  key={h.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    patch({ habitIds: on ? linked.filter((id) => id !== h.id) : [...linked, h.id] })
                  }
                  className="h-8 cursor-pointer rounded-full border px-3 text-[12.5px] font-semibold transition-colors"
                  style={
                    on
                      ? { borderColor: "transparent", background: `var(--dl-soft-${h.tone})`, color: habitTone(h.tone) }
                      : { borderColor: "var(--dl-line)", background: "var(--dl-surface)", color: "var(--dl-ink-3)" }
                  }
                >
                  {h.name}
                </button>
              );
            })}
          </div>
          {linkedHabits.length > 0 && (
            <div className="mt-3 divide-y divide-[var(--dl-line)]">
              {linkedHabits.map((h) => (
                <div key={h.id} className="flex items-center gap-3 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-semibold">{h.name}</span>
                    <span className="block text-[12px] text-[var(--dl-ink-3)]">
                      {h.streak}-day streak · {h.target}
                    </span>
                  </span>
                  <span className="flex gap-1">
                    {DAY_LETTERS.map((d, i) => {
                      const isToday = i === todayIdx;
                      return (
                        <button
                          key={i}
                          type="button"
                          disabled={!isToday}
                          aria-label={isToday ? `Tick ${h.name} today` : undefined}
                          onClick={() => toggleHabitToday(h.id)}
                          className="h-5 w-5 rounded-[6px] text-[9px] font-bold"
                          style={{
                            background: h.days[i] ? habitTone(h.tone) : "var(--dl-track)",
                            color: h.days[i] ? "var(--dl-on-tone)" : "var(--dl-ink-3)",
                            outline: isToday ? `1.5px solid ${habitTone(h.tone)}` : undefined,
                            outlineOffset: 1,
                            cursor: isToday ? "pointer" : "default",
                          }}
                        >
                          {d}
                        </button>
                      );
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <SavingsGoal goal={live} jars={state.savingsJars} jar={jarOfGoal(state, live)} onPick={(jarId) => change((s) => setGoalJar(s, live.id, jarId))} />

        <label className="block">
          <span className="dl-eyebrow">Notes</span>
          <textarea
            className="dl-input mt-2 min-h-[84px] w-full !resize-none py-2.5"
            placeholder="Why it matters, what's in the way, what helps…"
            value={extras.notes}
            onChange={(e) => patch({ notes: e.target.value })}
          />
        </label>

        {live.id && (
          <button
            type="button"
            onClick={onDelete}
            className="dl-btn dl-btn-ghost self-start text-[var(--dl-coral)]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete goal
          </button>
        )}
      </div>
    </>
  );
}

/* ===========================
   3. BOOK DETAIL DRAWER
   =========================== */

/** Spine colour and width of each shelf book, as on the live shelf. */
export const BOOK_LOOK: Record<string, { tone: ToneKey; width: number; height: number }> = {
  bk1: { tone: "blue", width: 52, height: 212.6 },
  bk2: { tone: "coral", width: 46, height: 199.8 },
  bk3: { tone: "ink", width: 38, height: 188.7 },
  bk4: { tone: "green", width: 56, height: 209 },
  bk5: { tone: "sky", width: 42, height: 194.2 },
  bk6: { tone: "violet", width: 60, height: 220 },
  bk7: { tone: "sun", width: 40, height: 185 },
  bk8: { tone: "pink", width: 44, height: 196.1 },
  bk9: { tone: "sky", width: 48, height: 205.3 },
  bk10: { tone: "green", width: 36, height: 183.2 },
  bk11: { tone: "sun", width: 40, height: 192.4 },
  bk12: { tone: "coral", width: 54, height: 214.5 },
  bk13: { tone: "violet", width: 46, height: 201.6 },
  bk14: { tone: "blue", width: 44, height: 197.9 },
};
const ADDED_TONES: ToneKey[] = ["blue", "coral", "green", "violet", "sky", "sun", "pink", "ink"];
export const bookLook = (id: string) => {
  if (BOOK_LOOK[id]) return BOOK_LOOK[id];
  // Added books get a tone and size of their own, the same every time
  let n = 0;
  for (const c of id) n = (n * 31 + c.charCodeAt(0)) % 9973;
  return { tone: ADDED_TONES[n % ADDED_TONES.length], width: 38 + (n % 19), height: 184 + (n % 33) };
};

/** Cover art, or a drawn cover in the book's own tone when the project has no image for it. */
export function BookCover({ book, className = "" }: { book: BookItem; className?: string }) {
  // The first page of an added PDF, kept on this device
  const local = useLocalFile(book.fileHash);
  const cover = book.cover || local?.cover;
  const background = toneGradient(coverTone(book, bookLook(book.id).tone));
  if (cover) {
    return (
      <img
        src={cover}
        alt={`${book.title} cover`}
        draggable={false}
        // The book's own colour until the picture is there
        style={{ background }}
        className={`aspect-[2/3] w-full rounded-[10px] object-cover ${className}`}
      />
    );
  }
  return <CoverArt book={book} background={background} className={className} />;
}

const BOOK_STATUSES = [
  { id: "read", label: "Read" },
  { id: "reading", label: "Reading" },
  { id: "want", label: "Want to read" },
] as const;

interface BookActions {
  onClose: () => void;
  onRead: (id: string) => void;
  onDelete: (id: string) => void;
}

export function BookDetailDrawer({ book, onClose, onRead, onDelete }: { book: BookItem | null } & BookActions) {
  return (
    <DrawerShell open={!!book} label={book?.title ?? "Book"} width={420} inset={false} onClose={onClose}>
      {book && <BookDrawerBody key={book.id} book={book} onClose={onClose} onRead={onRead} onDelete={onDelete} />}
    </DrawerShell>
  );
}

function BookDrawerBody({ book, onClose, onRead, onDelete }: { book: BookItem } & BookActions) {
  const { state, updateBook, startQueuedBook, change, showToast, dismissToast } = usePlanner();
  const [hoverStar, setHoverStar] = useState(0);
  const [editing, setEditing] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const closeForm = () => {
    setEditing(false);
    requestAnimationFrame(() => editButton.current?.focus());
  };
  const live = state.books.find((b) => b.id === book.id) || book;
  const tone = coverTone(live, bookLook(live.id).tone);
  const pct = Math.round((live.currentPage / Math.max(1, live.pages)) * 100);
  const rating = live.rating ?? 0;
  const finished = finishedDay(state, live);

  /* What marking it read changed, so that a second thought puts it back */
  const marked = useRef<{ day: string; pages: number; page: number; readTo: number; counted: boolean } | null>(null);

  const setStatus = (status: BookItem["status"]) => {
    const current = state.books.find((b) => b.status === "reading" && b.id !== live.id);
    // Finishing the book being read turns its last pages. One marked read from elsewhere was not read today
    let back: typeof marked.current = null;
    if (status === "read" && live.status === "reading" && live.currentPage < live.pages) {
      const readTo = markOf(live);
      const made = { day: state.currentDate, pages: live.pages - readTo, page: live.currentPage, readTo, counted: live.pages > readTo };
      marked.current = made;
      change((s) => turnTo(s, live.id, live.pages));
      if (made.counted) {
        showToast({
          title: "Book finished!",
          subtitle: `${made.pages} ${made.pages === 1 ? "page" : "pages"} counted for today.`,
          tone: "violet",
          icon: "sparkle",
          action: {
            label: "Don't count",
            run: () => {
              if (made.counted) change((s) => removePagesRead(s, made.day, made.pages));
              made.counted = false;
              dismissToast?.();
            },
          },
        });
      }
    } else if (status !== "read") {
      back = marked.current;
      marked.current = null;
      if (back?.counted) {
        const { day, pages } = back;
        back.counted = false;
        change((s) => removePagesRead(s, day, pages));
        dismissToast?.();
      }
    }
    if (status !== "want") {
      // Takes the book off the pile and puts the current one down, so only one is ever being read
      startQueuedBook(live.id);
    }
    // Back where it was. Opened again later instead, it starts over
    if (back) updateBook(live.id, { currentPage: back.page, readTo: back.readTo });
    if (status === "reading") {
      if (!back && live.status === "read") updateBook(live.id, { currentPage: 0, readTo: 0 });
    } else {
      updateBook(live.id, status === "read" ? { status, currentPage: live.pages } : { status });
      if (current) updateBook(current.id, { status: "reading" });
    }
  };

  return (
    <>
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute top-4 right-4 z-10 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-black/5"
      >
        <X className="h-4 w-4" />
      </button>
      <motion.div
        className="mx-auto mt-4 w-[170px] shrink-0"
        style={{ filter: "drop-shadow(0 24px 30px rgba(14,21,48,0.3))" }}
        initial={{ y: 24, rotate: -8, opacity: 0 }}
        animate={{ y: 0, rotate: -3, opacity: 1 }}
        transition={{ type: "spring", stiffness: 180, damping: 16, delay: 0.08 }}
      >
        <BookCover book={live} />
      </motion.div>
      {editing ? (
        <BookDetailsForm
          book={live}
          tone={tone}
          swatch={toneGradient}
          onCancel={closeForm}
          onSave={(details) => {
            change((s) => editBook(s, live.id, details));
            showToast({ title: "Changes saved", subtitle: details.title.trim() || live.title, tone: "green", icon: "check" });
            closeForm();
          }}
        />
      ) : (
        <>
          <h2 className="dl-display mt-6 text-center text-[32px] leading-[1.05] break-words">{live.title}</h2>
          <p className="mt-1 text-center text-[14px] text-[var(--dl-ink-2)]">
            {live.author} · {live.pages} pages
          </p>
          <button
            ref={editButton}
            type="button"
            onClick={() => setEditing(true)}
            className="dl-btn dl-btn-ghost dl-btn-sm mt-2 self-center pointer-coarse:min-h-[44px]"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit details
          </button>
        </>
      )}

      <div
        className="mt-5 flex justify-center gap-1"
        role="radiogroup"
        aria-label="Your rating"
        onMouseLeave={() => setHoverStar(0)}
      >
        {[1, 2, 3, 4, 5].map((n) => {
          const on = (hoverStar || rating) >= n;
          return (
            <motion.button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={`${n} stars`}
              whileHover={{ scale: 1.18, rotate: 8 }}
              whileTap={{ scale: 0.9 }}
              onMouseEnter={() => setHoverStar(n)}
              onClick={(e) => {
                updateBook(live.id, { rating: n });
                triggerBurst(e, n === 5 ? "Loved it!" : "Rated!", 680 + n * 45);
              }}
              className="cursor-pointer"
            >
              <Star
                className="h-7 w-7 transition-colors"
                strokeWidth={1.8}
                style={{ color: on ? "#d98a00" : "var(--dl-line-2)", fill: on ? "#ffc53d" : "none" }}
              />
            </motion.button>
          );
        })}
      </div>

      <div
        className="mt-5 grid grid-cols-3 gap-1 rounded-full border p-1"
        style={{ borderColor: "var(--dl-line)", background: "var(--dl-surface-2)" }}
      >
        {BOOK_STATUSES.map((s) => {
          const on = live.status === s.id;
          return (
            <button
              key={s.id}
              type="button"
              aria-pressed={on}
              onClick={(e) => {
                if (on) return;
                setStatus(s.id);
                if (s.id === "read") triggerBurst(e, "Finished!", 820);
              }}
              className="relative h-9 cursor-pointer rounded-full text-[12.5px] font-semibold transition-colors"
              style={{ color: on ? "#fff" : "var(--dl-ink-2)" }}
            >
              {on && (
                <motion.span
                  layoutId="dl-book-status"
                  className="absolute inset-0 rounded-full"
                  style={{ background: toneGradient(tone) }}
                  transition={{ type: "spring", stiffness: 380, damping: 32 }}
                />
              )}
              <span className="relative">{s.label}</span>
            </button>
          );
        })}
      </div>

      {live.status !== "want" && (
        <div className="mt-5">
          <p className="flex items-center justify-between text-[13px] text-[var(--dl-ink-2)]">
            <span>
              {live.status !== "read"
                ? `Page ${live.currentPage} of ${live.pages}`
                : finished
                  ? `Finished ${formatDayMonth(finished)}`
                  : "Finished"}
            </span>
            <span className="font-semibold text-[var(--dl-ink)] tabular-nums">{pct}%</span>
          </p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--dl-surface-2)]">
            <motion.div
              className="h-full rounded-full"
              style={{ background: toneGradient(tone, 90) }}
              initial={{ width: 0 }}
              animate={{ width: `${pct}%` }}
              transition={{ duration: 0.8, ease: EASE_OUT }}
            />
          </div>
        </div>
      )}

      <label className="mt-5 block">
        <span className="dl-eyebrow">Your notes</span>
        <textarea
          className="dl-input mt-2 min-h-[120px]"
          placeholder="A line you loved, a thought for later…"
          value={live.notes || ""}
          onChange={(e) => updateBook(live.id, { notes: e.target.value })}
        />
      </label>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <BookFile book={live} onRead={() => onRead(live.id)} />
        </div>
        <button type="button" onClick={() => onDelete(live.id)} className="dl-btn dl-btn-ghost">
          <Trash2 className="h-4 w-4" />
          Delete book
        </button>
      </div>
    </>
  );
}
