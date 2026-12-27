"use client";

import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Plus, Square, SquareCheck, StickyNote, X } from "lucide-react";
import { announce } from "@/components/shared/announce";
import { editedSticky, MAX_STICKY, MAX_STICKY_TEXT, stickyFull, stickyText, type StickyChange } from "@/lib/sticky";
import { usePlanner } from "@/lib/store";
import type { StickyItem } from "@/lib/types";

export type StickyDraft = Pick<StickyItem, "text" | "kind">;

const LONGEST = `${MAX_STICKY_TEXT} characters is the most one can hold.`;
/* 36px to click, 44px to touch */
const CELL = "flex h-9 w-9 shrink-0 items-center justify-center pointer-coarse:h-11 pointer-coarse:w-11";

/** On: a to-do, with a tick. Off: a plain note. It never takes the focus from the text beside it. */
function TodoToggle({ kind, onChange }: { kind: StickyItem["kind"]; onChange: (kind: StickyItem["kind"]) => void }) {
  const on = kind === "todo";
  const Icon = on ? SquareCheck : Square;
  return (
    <button
      type="button"
      aria-pressed={on}
      title={on ? "To-do, with a tick" : "Plain note"}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => onChange(on ? "note" : "todo")}
      className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[11.5px] font-semibold transition-colors pointer-coarse:h-11 pointer-coarse:px-3 ${
        on
          ? "bg-[var(--dl-primary-soft)] text-[var(--dl-primary-2)]"
          : "bg-[var(--dl-raised)] text-[var(--dl-ink-2)]"
      }`}
    >
      <Icon className="h-3.5 w-3.5" strokeWidth={2.2} />
      To-do
    </button>
  );
}

/** One item being edited, in its own place. Enter or leaving it saves, Escape does not. */
function StickyEdit({
  item,
  onClose,
}: {
  item: StickyItem;
  onClose: (change: StickyChange | null, byKey: boolean) => void;
}) {
  // As it was opened: another device may change it meanwhile
  const [opened] = useState(item);
  const [text, setText] = useState(item.text);
  const [kind, setKind] = useState(item.kind);
  const field = useRef<HTMLTextAreaElement>(null);
  const closed = useRef(false);

  const close = (save: boolean, byKey: boolean) => {
    if (closed.current) return; // leaving the field after Enter or Escape is not a second answer
    closed.current = true;
    onClose(save ? editedSticky(opened, { text, kind }) : null, byKey);
  };

  // Closing the drawer takes the field away, on some phones without it losing the focus first
  const latest = useRef({ text, kind, onClose });
  latest.current = { text, kind, onClose };
  useEffect(
    () => () => {
      const left = closed.current ? null : editedSticky(opened, latest.current);
      if (left) latest.current.onClose(left, false);
    },
    [opened],
  );

  useEffect(() => {
    const el = field.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, []);
  // As tall as its text
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  return (
    <div
      className="p-1.5"
      data-own-escape
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close(true, false);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || e.nativeEvent.isComposing) return;
        e.stopPropagation(); // it would also close the drawer
        close(false, true);
      }}
    >
      <div className="flex items-start gap-1.5">
        <TodoToggle kind={kind} onChange={setKind} />
        <textarea
          ref={field}
          rows={1}
          aria-label="Edit sticky item"
          value={text}
          maxLength={MAX_STICKY_TEXT}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            close(true, true);
          }}
          className="block min-w-0 flex-1 resize-none overflow-hidden rounded-xl border border-[var(--dl-line)] bg-[var(--dl-surface)] px-2.5 py-1.5 text-[13px] leading-snug text-[var(--dl-ink)] outline-none focus:border-[var(--dl-primary)] focus:ring-2 focus:ring-[var(--dl-primary)]/15 pointer-coarse:py-3"
        />
      </div>
      <p role="status" className="px-1 text-[11px] text-[var(--dl-ink-2)] not-empty:pt-1.5">
        {text.length >= MAX_STICKY_TEXT ? LONGEST : ""}
      </p>
    </div>
  );
}

/**
 * Notes and to-dos that belong to no day. Drawn in the sidebar and in the
 * drawer, which share what is being typed.
 */
export function StickySection({ draft, onDraft }: { draft: StickyDraft; onDraft: (draft: StickyDraft) => void }) {
  const { state, addSticky, updateSticky, removeSticky } = usePlanner();
  const [editing, setEditing] = useState<string | null>(null);
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  /** The item whose text gets the focus back once its edit has closed. */
  const returnTo = useRef<string | null>(null);
  const removedAt = useRef(-Infinity);

  const items = state.sticky ?? [];
  const full = stickyFull(state);
  const hint = full
    ? `${MAX_STICKY} is the most that fits. Remove one to add another.`
    : draft.text.length >= MAX_STICKY_TEXT
    ? LONGEST
    : "";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = stickyText(draft.text);
    if (!text || full) return;
    addSticky(text, draft.kind);
    onDraft({ ...draft, text: "" });
    announce(`Added to Sticky: ${text}`);
  };

  const closeEdit = (item: StickyItem, change: StickyChange | null, byKey: boolean) => {
    if (byKey) returnTo.current = item.id;
    setEditing((now) => (now === item.id ? null : now));
    if (change) updateSticky(item.id, change);
  };

  const remove = (e: React.MouseEvent<HTMLElement>, item: StickyItem) => {
    // The second click of a double click lands on the row that has just moved up
    if (e.detail > 0 && e.timeStamp - removedAt.current < 300) return;
    removedAt.current = e.timeStamp;
    // The button goes with its row, so the focus moves to a neighbour first
    const row = e.currentTarget.closest("li");
    const near = [row?.nextElementSibling, row?.previousElementSibling]
      .map((li) => li?.querySelector<HTMLElement>("[data-text]"))
      .find(Boolean);
    // A tap must not open the phone's keyboard, so the field is for keys only
    (near ?? (e.detail === 0 ? input.current : null))?.focus({ preventScroll: true });
    removeSticky(item.id);
  };

  return (
    <section aria-labelledby={`${id}-title`}>
      <div className="mb-2.5 flex items-baseline justify-between gap-2">
        <h3 id={`${id}-title`} className="dl-eyebrow">
          Sticky
        </h3>
        <span className="text-[11px] text-[var(--dl-ink-3)]">Stays until you remove it</span>
      </div>

      <form
        onSubmit={submit}
        className="flex items-center gap-2 rounded-full border border-[var(--dl-line)] bg-[var(--dl-surface-2)] p-1.5 focus-within:border-[var(--dl-primary)] focus-within:ring-2 focus-within:ring-[var(--dl-primary)]/15 pointer-coarse:p-1"
      >
        <TodoToggle kind={draft.kind} onChange={(kind) => onDraft({ ...draft, kind })} />
        <input
          ref={input}
          type="text"
          aria-label="New sticky item"
          aria-describedby={`${id}-hint`}
          placeholder={draft.kind === "todo" ? "Stick a to-do…" : "Stick a note…"}
          value={draft.text}
          maxLength={MAX_STICKY_TEXT}
          onChange={(e) => onDraft({ ...draft, text: e.target.value })}
          className="min-w-0 flex-1 bg-transparent text-[13px] text-[var(--dl-ink)] outline-none placeholder:text-[var(--dl-ink-3)] pointer-coarse:h-11"
        />
        <button
          type="submit"
          aria-label="Add to Sticky"
          disabled={full || !draft.text.trim()}
          className="dl-btn-primary flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full disabled:opacity-45 pointer-coarse:h-11 pointer-coarse:w-11"
        >
          <Plus className="h-4 w-4" strokeWidth={2.2} />
        </button>
      </form>
      <p id={`${id}-hint`} role="status" className="px-3 text-[11px] text-[var(--dl-ink-2)] not-empty:pt-1.5">
        {hint}
      </p>

      {items.length === 0 ? (
        <p className="mt-2.5 rounded-2xl bg-[var(--dl-soft-sun)] px-3.5 py-3 text-[12.5px] text-[var(--dl-ink-2)]">
          Nothing here yet. Unlike today&apos;s notes and tasks, these stay.
        </p>
      ) : (
        <ul className="relative mt-2.5 divide-y divide-[var(--dl-amber)]/20 rounded-2xl bg-[var(--dl-soft-sun)]">
          <AnimatePresence initial={false} mode="popLayout">
            {items.map((item) => {
              const done = item.kind === "todo" && item.done;
              return (
                <motion.li
                  layout="position"
                  key={item.id}
                  initial={{ opacity: 0, x: -16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, transition: { duration: 0.12 } }}
                  transition={{ type: "spring", stiffness: 380, damping: 32 }}
                >
                  {editing === item.id ? (
                    <StickyEdit item={item} onClose={(change, byKey) => closeEdit(item, change, byKey)} />
                  ) : (
                    <div className="flex items-start">
                      {item.kind === "todo" ? (
                        <button
                          type="button"
                          aria-label={`${done ? "Mark not done" : "Mark done"}: ${item.text}`}
                          onClick={() => updateSticky(item.id, { done: !done })}
                          className={`${CELL} cursor-pointer`}
                        >
                          <span className="dl-check" data-on={done}>
                            {done && <Check className="h-3 w-3" strokeWidth={3} />}
                          </span>
                        </button>
                      ) : (
                        <span className={`${CELL} text-[var(--dl-amber)]`} aria-hidden="true">
                          <StickyNote className="h-4 w-4" />
                        </span>
                      )}
                      <button
                        type="button"
                        data-text
                        ref={(el) => {
                          if (!el || returnTo.current !== item.id) return;
                          returnTo.current = null;
                          el.focus({ preventScroll: true });
                        }}
                        aria-label={`Edit: ${item.text}`}
                        onClick={() => setEditing(item.id)}
                        className={`min-w-0 flex-1 cursor-text rounded-lg px-1 py-[9px] text-left -outline-offset-2 text-[13px] leading-[18px] wrap-anywhere pointer-coarse:py-[13px] ${
                          done ? "text-[var(--dl-ink-2)] line-through" : "text-[var(--dl-ink)]"
                        }`}
                      >
                        {item.text}
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove: ${item.text}`}
                        onClick={(e) => remove(e, item)}
                        className={`${CELL} cursor-pointer text-[var(--dl-ink-3)] hover:text-[var(--dl-coral)]`}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
    </section>
  );
}
