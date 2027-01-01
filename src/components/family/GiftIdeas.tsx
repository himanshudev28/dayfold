"use client";

import React, { useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Pencil, Plus, Trash2 } from "lucide-react";
import { triggerBurst } from "@/components/shared/ConfettiBurst";
import { renameGift } from "@/lib/family/gifts";
import { usePlanner } from "@/lib/store";
import type { BirthdayItem } from "@/lib/types";

const ICON_BUTTON =
  "flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--dl-ink-2)] transition-colors hover:bg-[var(--dl-surface)] pointer-coarse:h-11 pointer-coarse:w-11";

/** One birthday's gift ideas: tick, reword, delete and add them without opening the editor. */
export function GiftIdeas({ birthday }: { birthday: BirthdayItem }) {
  const { toggleBirthdayGift, addBirthdayGift, removeBirthdayGift, change } = usePlanner();
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const { id, name, gifts, daysLeft } = birthday;
  const input = useRef<HTMLInputElement>(null);
  const deleteButtons = useRef(new Map<string, HTMLButtonElement>());
  const editButtons = useRef(new Map<string, HTMLButtonElement>());
  const keep = (map: Map<string, HTMLButtonElement>, key: string) => (node: HTMLButtonElement | null) => {
    if (!node) return;
    map.set(key, node);
    return () => void map.delete(key);
  };

  /** Ends the rewording; from the keyboard, focus goes back to the pencil. */
  const finish = (save: boolean, refocus: boolean) => {
    if (!editing) return;
    const { id: giftId, text } = editing;
    if (save) change((s) => renameGift(s, id, giftId, text));
    setEditing(null);
    if (refocus) requestAnimationFrame(() => editButtons.current.get(giftId)?.focus());
  };

  return (
    <div className="rounded-2xl p-4" style={{ background: "var(--dl-soft-pink)" }}>
      <p className="flex items-center justify-between gap-2 text-[12px] font-semibold" style={{ color: "var(--dl-tone-pink)" }}>
        <span>Gift ideas for {name}</span>
        <span className="shrink-0 tabular-nums">
          {gifts.length > 0 && `${gifts.filter((g) => g.done).length}/${gifts.length} · `}
          {daysLeft}d
        </span>
      </p>
      <div className="mt-2 space-y-1">
        <AnimatePresence initial={false}>
          {gifts.map((g, i) => (
            <motion.div
              key={g.id}
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.15 } }}
              className="flex items-center gap-1"
            >
              {editing?.id === g.id ? (
                <form
                  className="flex min-w-0 flex-1 items-center gap-1"
                  onSubmit={(e) => {
                    e.preventDefault();
                    finish(true, true);
                  }}
                  // Saved once focus leaves the field and its Save button together
                  onBlur={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget)) finish(true, false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") finish(false, true);
                  }}
                >
                  <input
                    autoFocus
                    className="dl-input min-w-0 flex-1 pointer-coarse:h-11"
                    maxLength={120}
                    aria-label={`Change gift idea: ${g.text}`}
                    value={editing.text}
                    onChange={(e) => setEditing({ id: g.id, text: e.target.value })}
                  />
                  <button type="submit" aria-label="Save gift idea" className={ICON_BUTTON} onMouseDown={(e) => e.preventDefault()}>
                    <Check className="h-4 w-4" />
                  </button>
                </form>
              ) : (
                <>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={g.done}
                    onClick={(e) => {
                      if (!g.done) triggerBurst(e, "Sorted", 720);
                      toggleBirthdayGift(id, g.id);
                    }}
                    className="flex min-h-9 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg text-left text-[13px] pointer-coarse:min-h-11"
                  >
                    <span
                      className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[6px] border-[1.5px] transition-colors"
                      style={{
                        borderColor: g.done ? "var(--dl-tone-pink)" : "var(--dl-line-2)",
                        background: g.done ? "var(--dl-tone-pink)" : "var(--dl-surface)",
                      }}
                    >
                      {g.done && <Check className="h-3 w-3 text-[var(--dl-on-tone)]" strokeWidth={3} />}
                    </span>
                    <span className={`min-w-0 break-words ${g.done ? "text-[var(--dl-ink-3)] line-through" : ""}`}>{g.text}</span>
                  </button>
                  <button
                    type="button"
                    ref={keep(editButtons.current, g.id)}
                    aria-label={`Edit gift idea: ${g.text}`}
                    onClick={() => setEditing({ id: g.id, text: g.text })}
                    className={`${ICON_BUTTON} hover:text-[var(--dl-primary)]`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    ref={keep(deleteButtons.current, g.id)}
                    aria-label={`Delete gift idea: ${g.text}`}
                    onClick={(e) => {
                      // From the keyboard (no click count), focus moves on before the row goes.
                      // A tap is left alone, so a phone does not open its keyboard.
                      if (e.detail === 0) {
                        const next = gifts[i + 1] ?? gifts[i - 1];
                        (next ? deleteButtons.current.get(next.id) : input.current)?.focus();
                      }
                      removeBirthdayGift(id, g.id);
                    }}
                    className={`${ICON_BUTTON} hover:text-[var(--dl-coral)]`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <form
        className="mt-2 flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.trim()) return;
          addBirthdayGift(id, draft);
          setDraft("");
        }}
      >
        <input
          ref={input}
          className="dl-input min-w-0 flex-1 pointer-coarse:h-11"
          placeholder="Add an idea…"
          maxLength={120}
          aria-label={`Add a gift idea for ${name}`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button
          type="submit"
          aria-label="Add gift idea"
          disabled={!draft.trim()}
          className="dl-btn dl-btn-primary h-10 w-10 shrink-0 rounded-full px-0 pointer-coarse:h-11 pointer-coarse:w-11"
        >
          <Plus className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
