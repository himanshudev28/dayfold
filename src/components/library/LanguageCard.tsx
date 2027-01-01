"use client";

/* The language cards: the deck to practise with, and the drawer that edits it. */
import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, ChevronUp, Flame, Languages, Pencil, RotateCcw, Trash2, X } from "lucide-react";
import { triggerBurst } from "@/components/shared/ConfettiBurst";
import { CARD, CardHead, DrawerShell, toneGradient } from "@/components/shared/Drawers";
import { EmptyLine } from "@/components/shared/EmptyLine";
import { weekdayIndex } from "@/lib/dates";
import {
  addCard,
  answerCard,
  deckOf,
  deleteCard,
  editCard,
  moveCard,
  restoreCard,
  shownOf,
  type CardText,
} from "@/lib/library/cards";
import { extrasOf, setExtra } from "@/lib/planner-docs";
import { newId, usePlanner } from "@/lib/store";
import type { FlashcardItem } from "@/lib/types";

const WEEK = ["M", "T", "W", "T", "F", "S", "S"];
const WEEK_DONE = 4;

export function LanguageCard() {
  const { state, demo, change, todayKey } = usePlanner();
  const todayIdx = weekdayIndex(todayKey);
  /* Which card is turned over: the one that takes its place shows its front */
  const [flippedId, setFlippedId] = useState<string | null>(null);
  const [practised, setPractised] = useState(false);
  const [editing, setEditing] = useState(false);
  const { deck, index, card } = shownOf(state, demo);
  const flipped = !!card && flippedId === card.id;
  const language = extrasOf(state).language || (demo ? "Spanish" : "");
  const title = language || "Language cards";

  /* The button that opened the drawer goes with the first card, so focus moves to the header's */
  const edit = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (editing) wasEditing.current = true;
    else if (wasEditing.current) {
      wasEditing.current = false;
      edit.current?.focus({ preventScroll: true });
    }
  }, [editing]);

  const answer = (e: React.MouseEvent, gotIt: boolean) => {
    if (gotIt) {
      // The demo's cheer is Spanish
      triggerBurst(e, demo && language === "Spanish" ? "¡Muy bien!" : "Well done!", 780);
      setPractised(true);
    }
    setFlippedId(null);
    change((s) => answerCard(s, demo, gotIt));
  };

  return (
    <div className={CARD} data-testid="language">
      <CardHead
        icon={Languages}
        tone="coral"
        title={title}
        sub={card ? `Card ${index + 1} of ${deck.length} · ${state.spanishXp} xp` : "Your own flashcards"}
        right={
          <>
            {demo && (
              <span className="dl-chip dl-chip-coral">
                <motion.span
                  className="inline-flex"
                  animate={{ scale: [1, 1.18, 1] }}
                  transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
                >
                  <Flame className="h-3 w-3" />
                </motion.span>
                {state.spanishStreak}d
              </span>
            )}
            <button
              ref={edit}
              type="button"
              onClick={() => setEditing(true)}
              className="dl-btn dl-btn-ghost dl-btn-sm pointer-coarse:min-h-[44px]"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit cards
            </button>
          </>
        }
      />
      {!card ? (
        <EmptyLine action={{ label: "Add your first card", onClick: () => setEditing(true) }}>No cards yet.</EmptyLine>
      ) : (
        <div className="grid gap-5 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] md:items-center">
          <div className="relative h-[150px]" style={{ perspective: 1000 }}>
            <AnimatePresence initial={false}>
              {/* Keyed by card, so a new one slides in with its answer still hidden */}
              <motion.div
                key={card.id}
                className="absolute inset-0"
                initial={{ opacity: 0, x: 60, rotate: 3 }}
                animate={{ opacity: 1, x: 0, rotate: 0 }}
                // The card leaving takes no more presses
                exit={{ opacity: 0, x: -60, rotate: -3, pointerEvents: "none" }}
                transition={{ type: "spring", stiffness: 260, damping: 26 }}
              >
                <motion.button
                  type="button"
                  aria-label={flipped ? `Meaning: ${card.prompt} Flip back` : `${card.answer} Show the meaning`}
                  onClick={() => setFlippedId(flipped ? null : card.id)}
                  className="relative h-full w-full cursor-pointer text-left"
                  style={{ transformStyle: "preserve-3d" }}
                  animate={{ rotateY: flipped ? 180 : 0 }}
                  transition={{ type: "spring", stiffness: 180, damping: 20 }}
                >
                  <Face tone="coral" eyebrow={title} foot={`Tap to flip${card.hint ? ` · hint: ${card.hint}` : ""}`}>
                    “{card.answer}”
                  </Face>
                  <Face tone="violet" eyebrow="Meaning" foot="Did you get it?" back>
                    {card.prompt}
                  </Face>
                </motion.button>
              </motion.div>
            </AnimatePresence>
          </div>
          <div className="flex flex-col gap-5">
            <div className="flex gap-2">
              <button type="button" onClick={(e) => answer(e, false)} className="dl-btn dl-btn-ghost flex-1 pointer-coarse:min-h-[44px]">
                <RotateCcw className="h-3.5 w-3.5" />
                Again
              </button>
              <button
                type="button"
                onClick={(e) => answer(e, true)}
                className="dl-btn dl-btn-primary flex-1 pointer-coarse:min-h-[44px]"
                style={{ background: "var(--dl-coral)", color: "var(--dl-on-tone)" }}
              >
                <Check className="h-3.5 w-3.5" />
                Got it
              </button>
            </div>
            {/* The week of practice is the demo's: none is recorded */}
            {demo && (
              <div>
                <p className="mb-2 text-[11px] font-semibold tracking-[0.14em] text-[var(--dl-ink-3)] uppercase">This week</p>
                <div className="flex items-center justify-between">
                  {WEEK.map((d, i) => {
                    const done = i < Math.min(WEEK_DONE, todayIdx) || (i === todayIdx && practised);
                    return (
                      <motion.span
                        key={i}
                        className="flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold"
                        initial={false}
                        animate={{ scale: done ? 1 : 0.85 }}
                        transition={{ type: "spring", stiffness: 420, damping: 12 }}
                        style={{
                          background: done ? toneGradient("coral") : "var(--dl-surface-2)",
                          color: done ? "#fff" : "var(--dl-ink-3)",
                          outline: i === todayIdx ? "2px solid var(--dl-coral)" : undefined,
                          outlineOffset: 2,
                        }}
                      >
                        {done ? <Flame className="h-3.5 w-3.5" /> : d}
                      </motion.span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      <CardsDrawer open={editing} onClose={() => setEditing(false)} />
    </div>
  );
}

function Face({
  tone,
  eyebrow,
  foot,
  back = false,
  children,
}: {
  tone: "coral" | "violet";
  eyebrow: string;
  foot: string;
  back?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className="absolute inset-0 flex flex-col justify-between gap-1 overflow-hidden rounded-[20px] p-4 text-white"
      style={{ background: toneGradient(tone), backfaceVisibility: "hidden", transform: back ? "rotateY(180deg)" : undefined }}
    >
      <span
        className={`pointer-events-none absolute h-24 w-24 rounded-full bg-white/15 ${back ? "-bottom-8 -left-8" : "-top-8 -right-8"}`}
      />
      <span className="text-[11px] font-bold tracking-[0.16em] text-white/80 uppercase">{eyebrow}</span>
      <p className="dl-display line-clamp-3 text-[22px] leading-[1.1] break-words">{children}</p>
      <span className="truncate text-[11.5px] text-white/80">{foot}</span>
    </div>
  );
}

const BLANK: CardText = { answer: "", prompt: "", hint: "" };
const ICON =
  "flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--dl-ink-3)] hover:bg-[var(--dl-surface-2)] hover:text-[var(--dl-ink)] aria-disabled:cursor-default aria-disabled:opacity-30 pointer-coarse:h-11 pointer-coarse:w-11";

function CardsDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <DrawerShell open={open} label="Your cards" width={440} inset={false} onClose={onClose}>
      <CardsEditor onClose={onClose} />
    </DrawerShell>
  );
}

function CardsEditor({ onClose }: { onClose: () => void }) {
  const { state, demo, change, showToast, dismissToast } = usePlanner();
  const deck = deckOf(state, demo);
  /* The field keeps what is typed; the planner keeps it trimmed */
  const [language, setLanguage] = useState(extrasOf(state).language);
  const [draft, setDraft] = useState(BLANK);
  const [editId, setEditId] = useState<string | null>(null);
  const first = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  /* The toast is outside the drawer, where Tab does not go: Undo is offered in here too */
  const [gone, setGone] = useState<{ card: FlashcardItem; at: number } | null>(null);

  const restore = (card: FlashcardItem, at: number) => {
    change((s) => restoreCard(s, demo, card, at));
    setGone(null);
    dismissToast?.();
  };

  const remove = (card: FlashcardItem, at: number) => {
    change((s) => deleteCard(s, demo, card.id));
    setGone({ card, at });
    const next = list.current?.querySelectorAll<HTMLElement>("[data-delete]");
    (next?.[at + 1] ?? next?.[at - 1] ?? first.current)?.focus();
    showToast({
      title: "Card deleted",
      subtitle: card.answer,
      tone: "coral",
      icon: "heart",
      action: {
        label: "Undo",
        run: () => restore(card, at),
      },
    });
  };

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h2 className="dl-display text-[30px] leading-tight">Your cards</h2>
        <button type="button" aria-label="Close" onClick={onClose} className={ICON}>
          <X className="h-4 w-4" />
        </button>
      </div>

      <label className="mt-4 block">
        <span className="dl-eyebrow">Language</span>
        <input
          className="dl-input mt-1.5 min-h-[44px]"
          maxLength={40}
          autoComplete="off"
          placeholder={demo ? "Spanish" : "The language you are learning"}
          value={language}
          onChange={(e) => {
            const value = e.target.value;
            setLanguage(value);
            change((s) => setExtra(s, "language", value));
          }}
        />
      </label>

      <form
        aria-label="New card"
        className="mt-5 flex flex-col gap-3 rounded-2xl bg-[var(--dl-surface-2)] p-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.answer.trim() || !draft.prompt.trim()) return;
          const id = newId("card");
          change((s) => addCard(s, demo, id, draft));
          setDraft(BLANK);
          first.current?.focus();
        }}
      >
        <CardFields value={draft} onChange={setDraft} firstRef={first} />
        <button type="submit" className="dl-btn dl-btn-primary min-h-[44px]">
          Add card
        </button>
      </form>

      <p className="dl-eyebrow mt-6">
        {deck.length} {deck.length === 1 ? "card" : "cards"}
      </p>
      <ul ref={list} className="mt-1 divide-y divide-[var(--dl-line)]">
        {deck.map((card, i) => (
          <li key={card.id} className="py-2">
            {editId === card.id ? (
              <EditRow
                card={card}
                onDone={(text) => {
                  if (text) change((s) => editCard(s, demo, card.id, text));
                  setEditId(null);
                  requestAnimationFrame(() => list.current?.querySelectorAll<HTMLElement>("[data-edit]")[i]?.focus());
                }}
              />
            ) : (
              <div className="flex flex-wrap items-center justify-end gap-x-1">
                {/* On a phone the four buttons take a row of their own */}
                <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
                  <p className="text-[13.5px] font-semibold break-words">{card.answer}</p>
                  <p className="text-[12.5px] break-words text-[var(--dl-ink-2)]">{card.prompt}</p>
                </div>
                {([-1, 1] as const).map((step) => {
                  const end = step < 0 ? i === 0 : i === deck.length - 1;
                  const Icon = step < 0 ? ChevronUp : ChevronDown;
                  return (
                    <button
                      key={step}
                      type="button"
                      aria-label={`Move ${card.answer} ${step < 0 ? "up" : "down"}`}
                      // Not `disabled`, which would drop the focus of the button that brought the card here
                      aria-disabled={end}
                      className={ICON}
                      onClick={(e) => {
                        if (end) return;
                        const button = e.currentTarget;
                        change((s) => moveCard(s, demo, card.id, step));
                        requestAnimationFrame(() => button.focus());
                      }}
                    >
                      <Icon className="h-4 w-4" />
                    </button>
                  );
                })}
                <button type="button" data-edit aria-label={`Edit ${card.answer}`} className={ICON} onClick={() => setEditId(card.id)}>
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  data-delete
                  aria-label={`Delete ${card.answer}`}
                  className={ICON}
                  onClick={(e) => {
                    // A double click must not take the next card along
                    if (e.detail <= 1) remove(card, i);
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {gone && !deck.some((c) => c.id === gone.card.id) && (
        <div role="status" className="mt-2 flex items-center justify-between gap-3 rounded-2xl bg-[var(--dl-surface-2)] py-1 pr-1 pl-3">
          <p className="min-w-0 truncate text-[12.5px] text-[var(--dl-ink-2)]">Deleted {gone.card.answer}</p>
          <button
            type="button"
            aria-label={`Undo deleting ${gone.card.answer}`}
            className="dl-btn dl-btn-ghost dl-btn-sm min-h-[44px] shrink-0"
            onClick={() => {
              const { card, at } = gone;
              restore(card, at);
              requestAnimationFrame(() => list.current?.querySelectorAll<HTMLElement>("[data-delete]")[at]?.focus());
            }}
          >
            Undo
          </button>
        </div>
      )}
    </>
  );
}

function CardFields({
  value,
  onChange,
  firstRef,
}: {
  value: CardText;
  onChange: (value: CardText) => void;
  firstRef?: React.Ref<HTMLInputElement>;
}) {
  const field = (key: keyof CardText, label: string, more?: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="block">
      <span className="dl-eyebrow">{label}</span>
      <input
        className="dl-input mt-1.5 min-h-[44px]"
        maxLength={120}
        autoComplete="off"
        value={value[key]}
        onChange={(e) => onChange({ ...value, [key]: e.target.value })}
        {...more}
      />
    </label>
  );
  return (
    <>
      {field("answer", "Front: the word or phrase", { required: true, ref: firstRef, ...(firstRef && { "data-autofocus": true }) } as React.InputHTMLAttributes<HTMLInputElement>)}
      {field("prompt", "Back: what it means", { required: true })}
      {field("hint", "Hint (optional)")}
    </>
  );
}

function EditRow({ card, onDone }: { card: FlashcardItem; onDone: (text: CardText | null) => void }) {
  const [value, setValue] = useState<CardText>({ answer: card.answer, prompt: card.prompt, hint: card.hint });
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => ref.current?.querySelector("input")?.focus(), []);
  return (
    <form
      ref={ref}
      aria-label={`Edit ${card.answer}`}
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.answer.trim() && value.prompt.trim()) onDone(value);
      }}
    >
      <CardFields value={value} onChange={setValue} />
      <div className="flex gap-2">
        <button type="submit" className="dl-btn dl-btn-primary min-h-[44px] flex-1">
          Save card
        </button>
        <button type="button" onClick={() => onDone(null)} className="dl-btn dl-btn-ghost min-h-[44px]">
          Cancel
        </button>
      </div>
    </form>
  );
}
