"use client";

import React, { useState } from "react";
import { HABIT_ICONS, HABIT_TONES, type HabitDraft } from "@/lib/today/habits";
import { HABIT_GLYPHS } from "./habitGlyphs";

const LABEL = "block text-[12px] font-semibold text-[var(--dl-ink-2)]";
/* The radios are off screen, so the shape beside them takes the focus ring */
const RING = "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--dl-primary)]";

/** Name, goal, icon and colour of one habit, new or being changed. Escape leaves it. */
export function HabitForm({
  initial,
  label,
  saveLabel,
  onSave,
  onCancel,
}: {
  initial: HabitDraft;
  label: string;
  saveLabel: string;
  onSave: (draft: HabitDraft) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const set = (patch: Partial<HabitDraft>) => setDraft((d) => ({ ...d, ...patch }));
  return (
    <form
      aria-label={label}
      onSubmit={(e) => {
        e.preventDefault();
        if (draft.name.trim()) onSave(draft);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        onCancel();
      }}
      className="col-span-full space-y-3 rounded-2xl border border-[var(--dl-line)] bg-[var(--dl-surface-2)] p-3"
    >
      <div className="grid grid-cols-1 gap-3 @min-[27.5rem]:grid-cols-2">
        <label className={LABEL}>
          Habit name
          <input
            autoFocus
            maxLength={40}
            value={draft.name}
            onChange={(e) => set({ name: e.target.value })}
            placeholder="Stretch"
            className="dl-input mt-1 h-11"
          />
        </label>
        <label className={LABEL}>
          Goal (optional)
          <input
            maxLength={40}
            value={draft.target}
            onChange={(e) => set({ target: e.target.value })}
            placeholder="10 minutes"
            className="dl-input mt-1 h-11"
          />
        </label>
      </div>
      <fieldset>
        <legend className={LABEL}>Icon</legend>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {HABIT_ICONS.map(({ id, label: name }) => {
            const Glyph = HABIT_GLYPHS[id];
            return (
              <label key={id} title={name} className="cursor-pointer">
                <input type="radio" name="habit-icon" aria-label={name} checked={draft.icon === id} onChange={() => set({ icon: id })} className="peer sr-only" />
                <span
                  aria-hidden="true"
                  className={`flex h-11 w-11 items-center justify-center rounded-[14px] border ${RING}`}
                  style={
                    draft.icon === id
                      ? { background: `var(--dl-soft-${draft.tone})`, borderColor: `var(--dl-tone-${draft.tone})`, color: `var(--dl-tone-${draft.tone})` }
                      : { background: "var(--dl-surface)", borderColor: "var(--dl-line)", color: "var(--dl-ink-2)" }
                  }
                >
                  <Glyph className="h-5 w-5" />
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <fieldset>
        <legend className={LABEL}>Colour</legend>
        <div className="mt-1 flex flex-wrap">
          {HABIT_TONES.map(({ id, label: name }) => (
            <label key={id} title={name} className="cursor-pointer">
              <input type="radio" name="habit-colour" aria-label={name} checked={draft.tone === id} onChange={() => set({ tone: id })} className="peer sr-only" />
              <span aria-hidden="true" className={`flex h-11 w-11 items-center justify-center rounded-full ${RING}`}>
                <span
                  className="block h-6 w-6 rounded-full"
                  style={{
                    background: `var(--dl-tone-${id})`,
                    boxShadow: draft.tone === id ? `0 0 0 2px var(--dl-surface-2), 0 0 0 4px var(--dl-tone-${id})` : undefined,
                  }}
                />
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onCancel} className="dl-btn dl-btn-ghost h-9 px-4 text-[13px] font-semibold pointer-coarse:h-11">
          Cancel
        </button>
        <button type="submit" disabled={!draft.name.trim()} className="dl-btn dl-btn-primary h-9 px-4 text-[13px] font-semibold pointer-coarse:h-11">
          {saveLabel}
        </button>
      </div>
    </form>
  );
}
