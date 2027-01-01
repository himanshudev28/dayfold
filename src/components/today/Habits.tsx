"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Check, Flame, Pencil, Plus } from "lucide-react";
import { triggerBurst } from "@/components/shared/ConfettiBurst";
import { DeleteButton } from "@/components/shared/DeleteButton";
import { formatDayMonth, formatWeekday, weekKeys, weekdayIndex } from "@/lib/dates";
import { newId, usePlanner } from "@/lib/store";
import { cardShown } from "@/lib/today/cards";
import { addCommonHabits, addHabit, editHabit, removeHabit, restoreHabit, type HabitDraft } from "@/lib/today/habits";
import type { HabitItem } from "@/lib/types";
import { HabitForm } from "./HabitForm";
import { HABIT_GLYPHS } from "./habitGlyphs";
import "./todayCards.css";

const NEW_HABIT: HabitDraft = { name: "", target: "", icon: "move", tone: "sky" };
const HEAD_BUTTON = "dl-btn dl-btn-ghost h-8 shrink-0 px-2.5 text-[12px] font-semibold pointer-coarse:h-11 pointer-coarse:min-w-11";

export function Habits() {
  const { state, toggleHabitDay, toggleHabitToday, todayKey, change, showToast } = usePlanner();
  const [adding, setAdding] = useState(false);
  const [managing, setManaging] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  // Where the keyboard goes when a form closes, once it is drawn again
  const [returnTo, setReturnTo] = useState<string | null>(null);
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!returnTo) return;
    card.current?.querySelector<HTMLElement>(`[data-focus="${returnTo}"]`)?.focus();
    setReturnTo(null);
  }, [returnTo]);
  const none = state.habits.length === 0;
  // The last habit gone, editing is over: the next ones open ready to tick
  if (none && managing) setManaging(false);
  const inEdit = managing;

  const closeAdd = () => {
    setAdding(false);
    setReturnTo("add");
  };
  const closeEdit = (id: string) => {
    setEditingId(null);
    setReturnTo(id);
  };
  const remove = (habit: HabitItem) => {
    const result = removeHabit(state, habit.id);
    if (!result) return;
    change((s) => removeHabit(s, habit.id)?.state ?? s);
    showToast({
      title: "Habit deleted",
      subtitle: habit.name,
      tone: "coral",
      icon: "heart",
      action: { label: "Undo", run: () => change((s) => restoreHabit(s, result.removed)) },
    });
  };
  const todayIdx = weekdayIndex(todayKey);
  const weekDates = weekKeys(todayKey);
  const habitsDoneCount = state.habits.filter((h) => h.days[todayIdx] || h.doneToday).length;
  if (!cardShown(state, "habits")) return null;
  return (
    <div id="today-habits" ref={card} data-rows className="dl-card @container p-5 md:p-6 lg:only:col-span-full">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--dl-soft-coral)] text-[var(--dl-coral)]">
            <Flame className="h-[18px] w-[18px]" />
          </span>
          <div>
            <h2 className="dl-label">Habits</h2>
            <p className="text-[13px] text-[var(--dl-ink-2)]">
              {none
                ? "Small things, most days"
                : inEdit
                ? "Change or delete a habit"
                : `${habitsDoneCount} of ${state.habits.length} done today · tap a habit to tick it`}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {!none && (
            <>
              <span className="mr-1 hidden text-[13px] font-bold text-[var(--dl-ink)] tabular-nums sm:inline">
                {habitsDoneCount}/{state.habits.length}
              </span>
              <button
                type="button"
                aria-label={inEdit ? "Done editing habits" : "Edit habits"}
                onClick={() => {
                  setManaging(!inEdit);
                  setEditingId(null);
                }}
                className={HEAD_BUTTON}
              >
                {inEdit ? "Done" : <Pencil className="h-3.5 w-3.5" />}
              </button>
            </>
          )}
          <button
            type="button"
            data-focus="add"
            aria-label="Add habit"
            aria-expanded={adding}
            onClick={() => setAdding(true)}
            className={HEAD_BUTTON}
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>

      {adding && (
        <div className="mt-4 grid">
          <HabitForm
            label="New habit"
            saveLabel="Add habit"
            initial={NEW_HABIT}
            onSave={(draft) => {
              const id = newId("h");
              change((s) => addHabit(s, id, draft));
              closeAdd();
            }}
            onCancel={closeAdd}
          />
        </div>
      )}

      {none && !adding && (
        <div className="mt-4 flex flex-col items-center gap-2 rounded-2xl border border-dashed border-[var(--dl-line)] px-4 py-4 text-center">
          <p className="text-[13px] text-[var(--dl-ink-3)]">No habits yet.</p>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => setAdding(true)} className="dl-btn dl-btn-primary h-9 px-4 text-[13px] font-semibold pointer-coarse:h-11">
              Add your first habit
            </button>
            <button
              type="button"
              onClick={() => {
                change(addCommonHabits);
                setReturnTo("add");
              }}
              className="dl-btn dl-btn-ghost h-9 px-4 text-[13px] font-semibold pointer-coarse:h-11"
            >
              Use six common ones
            </button>
          </div>
        </div>
      )}

      <div className="mt-4 grid grid-cols-1 @min-[27.5rem]:grid-cols-2 gap-3">
        {state.habits.map((h) => {
          const Icon = HABIT_GLYPHS[h.icon] ?? Plus;
          // The theme's tone: softer on dark, with a dark mark on it
          const tone = `var(--dl-tone-${h.tone})`;
          const dayLetters = ["M", "T", "W", "T", "F", "S", "S"];
          const isDoneToday = Boolean(h.days[todayIdx] || h.doneToday);
          if (inEdit) {
            if (editingId === h.id) {
              return (
                <HabitForm
                  key={h.id}
                  label={`Edit ${h.name}`}
                  saveLabel="Save habit"
                  initial={h}
                  onSave={({ name, target, icon, tone }) => {
                    change((s) => editHabit(s, h.id, { name, target, icon, tone }));
                    closeEdit(h.id);
                  }}
                  onCancel={() => closeEdit(h.id)}
                />
              );
            }
            return (
              <div key={h.id} className="flex min-w-0 items-center gap-2.5 rounded-2xl border border-[var(--dl-line)] px-3 py-2">
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                  style={{ background: `var(--dl-soft-${h.tone})`, color: tone }}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-[var(--dl-ink)]">{h.name}</span>
                <button
                  type="button"
                  data-focus={h.id}
                  aria-label={`Edit ${h.name}`}
                  onClick={() => setEditingId(h.id)}
                  className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--dl-ink-3)] hover:text-[var(--dl-ink)] pointer-coarse:h-11 pointer-coarse:w-11"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <DeleteButton
                  name={h.name}
                  last={() => card.current?.querySelector<HTMLElement>('[data-focus="add"]') ?? null}
                  onDelete={() => remove(h)}
                  className="pointer-coarse:flex pointer-coarse:h-11 pointer-coarse:w-11 pointer-coarse:items-center pointer-coarse:justify-center"
                />
              </div>
            );
          }
          return (
            <motion.div
              key={h.id}
              whileTap={{ scale: 0.985 }}
              onClick={(e) => {
                const nextOn = !isDoneToday;
                toggleHabitToday(h.id);
                if (nextOn) triggerBurst(e, `🔥 ${h.streak + 1}d streak!`, 780);
              }}
              className="dl-habit flex min-w-0 cursor-pointer items-center gap-2.5 rounded-2xl border px-3 py-3.5 hover:-translate-y-0.5 hover:shadow-sm"
              style={{
                background: isDoneToday
                  ? `var(--dl-soft-${h.tone})`
                  : "var(--dl-surface)",
                borderColor: isDoneToday
                  ? `color-mix(in srgb, ${tone} 45%, transparent)`
                  : "var(--dl-line)",
              }}
            >
              <span
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] transition-colors"
                style={{
                  background: isDoneToday ? tone : `var(--dl-soft-${h.tone})`,
                  color: isDoneToday ? "var(--dl-on-tone)" : tone,
                }}
              >
                {isDoneToday ? <Check className="h-5 w-5" strokeWidth={3} /> : <Icon className="h-5 w-5" />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1.5">
                  <div className="truncate text-[14.5px] leading-[19px] font-semibold text-[var(--dl-ink)]">
                    {h.name}
                  </div>
                  <span className="shrink-0 text-[11.5px] font-semibold" style={{ color: tone }}>
                    {h.isNew ? "New" : `🔥 ${h.streak}d`}
                  </span>
                </div>
                <div className="truncate text-[12px] leading-[18px] text-[var(--dl-ink-3)]">{h.target}</div>
                <div className="mt-1.5 flex items-center gap-[3px]" onClick={(e) => e.stopPropagation()}>
                  {dayLetters.map((letter, idx) => {
                    const on = h.days[idx];
                    const date = weekDates[idx];
                    const today = idx === todayIdx;
                    return (
                      <button
                        key={idx}
                        type="button"
                        aria-label={`${h.name}, ${formatWeekday(date)} ${formatDayMonth(date)}`}
                        aria-pressed={on}
                        disabled={idx > todayIdx}
                        onClick={() => toggleHabitDay(h.id, idx)}
                        // The ::before widens what a finger or pointer can hit
                        className={`relative flex h-4 flex-1 cursor-pointer items-center justify-center rounded-[5px] text-[8.5px] font-bold transition-colors before:absolute before:-inset-x-px before:-inset-y-1.5 disabled:cursor-default sm:w-4 sm:flex-none ${
                          on ? "" : today ? "" : "bg-[var(--dl-track)] text-[var(--dl-ink-3)]"
                        }`}
                        style={{
                          ...(on ? { background: tone, color: "var(--dl-on-tone)" } : today ? { color: tone } : {}),
                          // Today keeps a ring, ticked or not
                          ...(today ? { boxShadow: on ? `0 0 0 1px var(--dl-surface), 0 0 0 2.5px ${tone}` : `inset 0 0 0 1.5px ${tone}` } : {}),
                        }}
                      >
                        {letter}
                      </button>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
