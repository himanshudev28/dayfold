"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUp, Clock, NotebookPen, PanelRightClose, X } from "lucide-react";
import { addDays, formatTimeOfDay, weekdayIndex } from "@/lib/dates";
import { usePlanner } from "@/lib/store";
import { useNow } from "@/lib/useNow";
import { INITIAL_STATE, TONE_HEX } from "@/lib/seed";
import { formatClock, formatDuration, getDayStatus, isBlockActive, todaysEvents } from "@/lib/schedule";
import { MiniRing } from "@/components/shared/MiniRing";
import { StickySection, type StickyDraft } from "./StickySection";
import { useDialog } from "./useDialog";

export function DayNotesSidebar() {
  const {
    state,
    addNote,
    removeNote,
    notesDrawerOpen,
    setNotesDrawerOpen,
    setSelectedBlockId,
    setActiveView,
    todayKey,
    account,
    syncStatus,
    lastSyncedAt,
    notice,
    firstSignIn,
  } = usePlanner();
  const now = useNow(60 * 1000);
  const [draft, setDraft] = useState("");
  const [stickyDraft, setStickyDraft] = useState<StickyDraft>({ text: "", kind: "note" });
  const [collapsed, setCollapsed] = useState(false);
  const dock = useRef<HTMLButtonElement>(null);
  const collapseButton = useRef<HTMLButtonElement>(null);
  /** Where the page's content was before the panel came or went. */
  const slideFrom = useRef<number | null>(null);
  const pageContent = () => document.querySelector<HTMLElement>("main > div > *");

  const collapse = (next: boolean) => {
    slideFrom.current = pageContent()?.getBoundingClientRect().left ?? null;
    setCollapsed(next);
  };

  // The column's width changes at once; the page then glides from where it was (transform only)
  useLayoutEffect(() => {
    const from = slideFrom.current;
    if (from === null) return;
    slideFrom.current = null;
    // The button that was pressed has gone: the keyboard moves to its counterpart
    (collapsed ? dock : collapseButton).current?.focus({ preventScroll: true });
    const page = pageContent();
    if (!page?.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const by = from - page.getBoundingClientRect().left;
    const glide = page.animate([{ transform: `translateX(${by}px)` }, { transform: "translateX(0)" }], {
      duration: 500,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
    });
    return () => glide.cancel();
  }, [collapsed]);
  // The first sign-in question takes over the keyboard while it is up
  const drawer = useDialog<HTMLDivElement>(notesDrawerOpen && !firstSignIn, () => setNotesDrawerOpen(false));

  // From Tailwind's xl on (1280px) the sidebar takes its place: unseen, it would still hold Tab
  useEffect(() => {
    if (!notesDrawerOpen) return;
    const wide = window.matchMedia("(min-width: 80rem)");
    const check = () => {
      if (!wide.matches) return;
      const at = document.activeElement as HTMLElement | null;
      if (drawer.current?.contains(at)) at?.blur(); // which saves an item being edited
      setNotesDrawerOpen(false);
      // Asking for the notes here brings back a panel that was put away
      if (collapsed) collapse(false);
    };
    check();
    wide.addEventListener("change", check);
    return () => wide.removeEventListener("change", check);
    // collapse is new on every render; what it reads does not change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notesDrawerOpen, setNotesDrawerOpen, drawer, collapsed]);

  const nowMin = now.getHours() * 60 + now.getMinutes();
  const events = todaysEvents(state.calendarEvents, todayKey);
  const upcoming = getDayStatus([...state.blocks, ...events], nowMin).upcoming.slice(0, 3);

  const todayIdx = weekdayIndex(todayKey);
  const habitsDone = state.habits.filter((h) => h.days[todayIdx] || h.doneToday).length;
  const tomorrowKey = addDays(todayKey, 1);
  const tomorrow = state.calendarEvents
    .filter((e) => e.date === tomorrowKey && !e.done)
    .sort((a, b) => (a.time ?? "99").localeCompare(b.time ?? "99"))
    .slice(0, 4);

  // What is really true about where the latest edits are
  const syncLine = notice
    ? "Changes are not being saved"
    : !account
    ? `Synced locally · ${formatTimeOfDay(now)}`
    : syncStatus === "saved"
    ? lastSyncedAt
      ? `Synced · ${formatTimeOfDay(new Date(lastSyncedAt))}`
      : "Synced"
    : syncStatus === "saving" || syncStatus === "starting"
    ? "Saving online…"
    : syncStatus === "offline"
    ? "Offline · saved on this device"
    : syncStatus === "paused"
    ? "Sync paused · saved on this device"
    : "Not synced · saved on this device";

  const submitNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    addNote(draft);
    setDraft("");
  };

  const content = (isDrawer: boolean) => (
    <div data-day-notes className="flex h-full flex-col bg-[var(--dl-surface)]">
      {/* Header */}
      <div className="flex items-center justify-between px-4 pt-5 pb-1">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
            style={{ background: "var(--dl-ai)" }}
          >
            <NotebookPen className="h-[18px] w-[18px]" strokeWidth={2} />
          </div>
          <div className="min-w-0">
            <h2 className="dl-font-display text-[19px] leading-tight text-[var(--dl-ink)] truncate">
              Day notes
            </h2>
            <p className="text-[11px] text-[var(--dl-ink-3)] truncate">
              Up next · thoughts · saved on this device
            </p>
          </div>
        </div>
        {isDrawer ? (
          <button
            type="button"
            onClick={() => setNotesDrawerOpen(false)}
            aria-label="Close notes"
            className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--dl-ink-3)] hover:bg-[var(--dl-surface-2)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <button
            ref={collapseButton}
            type="button"
            onClick={() => collapse(true)}
            aria-label="Collapse Day notes"
            title="Collapse"
            className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--dl-ink-3)] hover:bg-[var(--dl-surface-2)] cursor-pointer"
          >
            <PanelRightClose className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Scrollable Body */}
      <div className="dl-scroll flex-1 overflow-y-auto px-4 pt-6 pb-4 space-y-6">
        {/* Coming up next */}
        <section>
          <h3 className="dl-font-display text-[25px] leading-tight text-[var(--dl-ink)] mb-3.5">
            Coming up <span className="italic">next.</span>
          </h3>
          <div className="space-y-2.5">
            {upcoming.length === 0 && (
              <p className="text-[13px] text-[var(--dl-ink-3)]">Nothing else on today&apos;s plan. The rest is yours.</p>
            )}
            {upcoming.map((b) => {
              const isNow = isBlockActive(b, nowMin);
              const rel = isNow ? "Now" : formatDuration(b.startMin - nowMin);
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    if (events.some((e) => e.id === b.id)) setActiveView("calendar");
                    else setSelectedBlockId(b.id);
                    if (isDrawer) setNotesDrawerOpen(false);
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-2xl p-3 text-left transition-transform hover:scale-[1.01] cursor-pointer"
                  style={{
                    background: isNow ? "var(--dl-soft-blue)" : "var(--dl-surface-2)",
                  }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="h-8 w-1 rounded-full shrink-0"
                      style={{ background: TONE_HEX[b.tone] }}
                    />
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-semibold text-[var(--dl-ink)]">
                        {b.title}
                      </div>
                      <div className="truncate text-[11px] text-[var(--dl-ink-2)]">
                        {formatClock(b.startMin)}–{formatClock(b.startMin + b.durationMin)} ·{" "}
                        {b.subtitle}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                      isNow
                        ? "bg-[var(--dl-raised)] text-[var(--dl-coral)] border border-[var(--dl-coral)]/25"
                        : "bg-[var(--dl-raised)]/85 text-[var(--dl-ink-2)]"
                    }`}
                  >
                    <Clock className="h-3 w-3" />
                    {rel}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <StickySection key={String(state !== INITIAL_STATE)} draft={stickyDraft} onDraft={setStickyDraft} />

        {/* Notes */}
        <section>
          <div className="dl-eyebrow mb-2.5">NOTES</div>
          <div className="rounded-2xl border border-[var(--dl-line)] bg-[var(--dl-surface)] divide-y divide-[var(--dl-line)]">
            {state.notes.length === 0 && (
              <p className="px-3.5 py-3 text-[12.5px] text-[var(--dl-ink-2)]">No notes yet today.</p>
            )}
            {/* Keyed by what is loaded: the saved notes replacing the demo's are not "new" */}
            <AnimatePresence key={String(state !== INITIAL_STATE)} initial={false}>
              {state.notes.map((n) => (
                <motion.div
                  key={n.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, transition: { duration: 0.15 } }}
                  transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                  className="flex gap-2.5 py-3 pl-3.5 pr-1.5 text-[12.5px] leading-snug"
                >
                  <span className="shrink-0 pt-px text-[11px] font-bold tabular-nums text-[var(--dl-ink-3)]">
                    {n.time}
                  </span>
                  <p className="min-w-0 flex-1 text-[var(--dl-ink)] [overflow-wrap:anywhere]">{n.text}</p>
                  <button
                    type="button"
                    data-delete-note
                    aria-label={`Delete note: ${n.text}`}
                    onClick={(e) => {
                      // The button goes with its row: the keyboard moves to a neighbour or the field
                      if (e.detail === 0) {
                        const panel = e.currentTarget.closest("[data-day-notes]");
                        const all = [...(panel?.querySelectorAll<HTMLElement>("[data-delete-note]") ?? [])];
                        const at = all.indexOf(e.currentTarget);
                        (all[at + 1] ?? all[at - 1] ?? panel?.querySelector<HTMLElement>("[data-new-note]"))?.focus();
                      }
                      removeNote(n.id);
                    }}
                    className="-my-1.5 flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--dl-ink-3)] hover:bg-[var(--dl-surface-2)] hover:text-[var(--dl-coral)] pointer-coarse:-my-3 pointer-coarse:h-11 pointer-coarse:w-11"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </section>

        {/* Today so far */}
        <section>
          <div className="dl-eyebrow mb-2.5">TODAY SO FAR</div>
          <div className="grid grid-cols-4 gap-2">
            {[
              {
                label: "Water",
                value: `${state.waterGlasses}/${state.waterGoal}`,
                pct: state.waterGlasses / state.waterGoal,
                color: "var(--dl-sky)",
              },
              {
                label: "Steps",
                value: `${(state.steps / 1000).toFixed(1)}k`,
                pct: state.steps / state.stepsGoal,
                color: "var(--dl-mint)",
              },
              {
                label: "Focus",
                value: `${state.focusSessionsDone}/${state.focusSessionsTotal}`,
                pct: state.focusSessionsDone / state.focusSessionsTotal,
                color: "var(--dl-tone-violet)",
              },
              {
                label: "Habits",
                value: `${habitsDone}/${state.habits.length}`,
                pct: habitsDone / state.habits.length,
                color: "var(--dl-coral)",
              },
            ].map((item) => (
              <div
                key={item.label}
                className="flex flex-col items-center rounded-2xl bg-[var(--dl-surface-2)] py-2.5 px-1"
              >
                <MiniRing value={item.pct} size={42} stroke={4} color={item.color} />
                <div className="mt-1.5 text-[11px] font-bold text-[var(--dl-ink)] tabular-nums">
                  {item.value}
                </div>
                <div className="text-[10px] text-[var(--dl-ink-3)]">{item.label}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Tomorrow */}
        <section>
          <div className="dl-eyebrow mb-2.5">TOMORROW</div>
          <div className="space-y-2 text-[12px]">
            {tomorrow.length === 0 && (
              <p className="text-[var(--dl-ink-2)]">Nothing on the calendar yet.</p>
            )}
            {tomorrow.map((item) => (
              <div key={item.id} className="flex items-center gap-2.5 text-[var(--dl-ink-2)]">
                <span className="w-10 text-[11px] font-bold tabular-nums text-[var(--dl-ink-3)]">
                  {item.time ?? "—"}
                </span>
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ background: TONE_HEX[item.tone] }}
                />
                <span className="truncate text-[var(--dl-ink)]">{item.title}</span>
              </div>
            ))}
          </div>
          <div className="mt-3 text-[10px] text-[var(--dl-ink-3)]" suppressHydrationWarning>
            {syncLine}
          </div>
        </section>
      </div>

      {/* Bottom Sticky Input */}
      <form onSubmit={submitNote} className="bg-[var(--dl-surface)] p-3">
        <div className="flex items-center gap-2 rounded-full border border-[var(--dl-line)] bg-[var(--dl-surface-2)] pl-4 pr-1.5 py-1.5 focus-within:border-[var(--dl-primary)] focus-within:ring-2 focus-within:ring-[var(--dl-primary)]/15">
          <input
            data-new-note
            type="text"
            aria-label="New note"
            placeholder="Jot a note…"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="min-w-0 flex-1 bg-transparent text-[13px] text-[var(--dl-ink)] placeholder:text-[var(--dl-ink-3)] outline-none"
          />
          <button
            type="submit"
            aria-label="Save note"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white transition-all cursor-pointer disabled:opacity-45"
            style={{ background: "var(--dl-ai)" }}
            disabled={!draft.trim()}
          >
            <ArrowUp className="h-4 w-4" strokeWidth={2.2} />
          </button>
        </div>
      </form>
    </div>
  );

  return (
    <>
      {/* From xl: a card floating beside the page. popLayout lets the page take the room at once */}
      <AnimatePresence initial={false} mode="popLayout">
        {!collapsed && (
          <motion.aside
            key="day-notes"
            initial={{ opacity: 0, x: "100%" }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: "100%", transition: { duration: 0.35, ease: [0.4, 0, 0.2, 1] } }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="hidden xl:block w-[370px] shrink-0 h-full py-4 pr-4"
          >
            <div className="h-full overflow-hidden rounded-[26px] bg-[var(--dl-surface)] shadow-[var(--dl-shadow)]">
              {content(false)}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
      {collapsed && (
        <div className="hidden xl:flex fixed right-4 bottom-5 z-30 rounded-full bg-[var(--dl-surface)] p-1.5 shadow-[0_14px_34px_-14px_rgba(14,21,48,0.45)] anim-in">
          <button
            ref={dock}
            type="button"
            onClick={() => collapse(false)}
            className="flex h-10 cursor-pointer items-center gap-2 rounded-full px-4 text-[13px] font-semibold text-white transition-transform hover:scale-105 active:scale-95"
            style={{ background: "var(--dl-ai)" }}
          >
            <NotebookPen className="h-4 w-4" />
            Day notes
          </button>
        </div>
      )}

      {/* Tablet / Mobile Drawer with spring slide-in */}
      <AnimatePresence>
        {notesDrawerOpen && (
          <div className="fixed inset-0 z-50 flex justify-end xl:hidden">
            <motion.button
              type="button"
              aria-label="Close overlay"
              tabIndex={-1}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setNotesDrawerOpen(false)}
              className="absolute inset-0 bg-[#0e1530]/40"
            />
            <motion.div
              ref={drawer}
              role="dialog"
              aria-modal="true"
              aria-label="Day notes"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 320, damping: 32 }}
              className="relative z-10 h-full w-full max-w-[420px] bg-[var(--dl-surface)] pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] shadow-2xl"
            >
              {content(true)}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
