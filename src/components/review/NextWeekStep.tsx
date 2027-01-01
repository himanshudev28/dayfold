import React, { useRef } from "react";
import { Plus, X } from "lucide-react";
import { WORDS, type Suggestion } from "@/lib/review/week";

interface Props {
  slots: string[];
  ideas: Suggestion[];
  word: string;
  addToToday: boolean;
  onSlot: (index: number, text: string, typed: boolean) => void;
  onWord: (word: string) => void;
  onAddToToday: (on: boolean) => void;
}

const CHIP = "review-press inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-left text-[12.5px] cursor-pointer disabled:cursor-default disabled:opacity-50 sm:min-h-9";

export function NextWeekStep({ slots, ideas, word, addToToday, onSlot, onWord, onAddToToday }: Props) {
  const free = slots.findIndex((s) => !s.trim());
  const inputs = useRef<(HTMLInputElement | null)[]>([]);

  // The picked chip leaves the list, so the keyboard is moved first: to another
  // chip while there is room for one, otherwise to the slot just filled
  const pick = (chip: HTMLElement, text: string) => {
    const room = slots.filter((s) => !s.trim()).length > 1;
    const other = (chip.nextElementSibling ?? chip.previousElementSibling) as HTMLElement | null;
    ((room && other) || inputs.current[free])?.focus();
    onSlot(free, text, false);
  };
  // A word written elsewhere still shows as the chosen one
  const words = word && !WORDS.includes(word) ? [...WORDS, word] : WORDS;
  return (
    <div className="space-y-4">
      <fieldset className="space-y-2">
        <legend className="dl-label mb-2">Next week&rsquo;s three</legend>
        {slots.map((slot, i) => (
          <div key={i} className="flex items-center gap-2">
            <span aria-hidden="true" className="dl-font-display w-5 shrink-0 text-center text-[20px] text-[var(--dl-ink-3)]">
              {i + 1}
            </span>
            <input
              ref={(el) => {
                inputs.current[i] = el;
              }}
              type="text"
              value={slot}
              onChange={(e) => onSlot(i, e.target.value, true)}
              aria-label={`Priority ${i + 1}`}
              placeholder="Write your own…"
              maxLength={200}
              className="h-11 min-w-0 flex-1 rounded-xl border border-[var(--dl-line)] bg-[var(--dl-surface-2)] px-3 text-[14px] text-[var(--dl-ink)] outline-none focus:border-[var(--dl-primary)] focus-visible:ring-2 focus-visible:ring-[var(--dl-primary)]"
            />
            <button
              type="button"
              aria-label={`Clear priority ${i + 1}`}
              disabled={!slot}
              onClick={(e) => {
                // The button goes dead with the slot empty: the keyboard stays in the row
                (e.currentTarget.previousElementSibling as HTMLElement | null)?.focus();
                onSlot(i, "", false);
              }}
              className="review-press flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--dl-ink-3)] cursor-pointer disabled:invisible"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </fieldset>

      {ideas.length > 0 && (
        <section>
          <h3 className="dl-label mb-2">{free < 0 ? "Suggestions · clear a slot to use one" : "Suggestions"}</h3>
          <div className="flex flex-wrap gap-2">
            {ideas.map((idea) => (
              <button
                key={idea.text}
                type="button"
                disabled={free < 0}
                onClick={(e) => pick(e.currentTarget, idea.text)}
                className={`${CHIP} border-[var(--dl-line)] text-[var(--dl-ink)]`}
              >
                <Plus className="h-3.5 w-3.5 shrink-0 text-[var(--dl-ink-3)]" />
                <span className="min-w-0 break-words">{idea.text}</span>
                <span className="shrink-0 text-[10.5px] text-[var(--dl-ink-3)]">{idea.from}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {slots.some((s) => s.trim()) && (
        <label className="flex min-h-11 items-center gap-2.5 text-[13px] text-[var(--dl-ink)] cursor-pointer">
          <input
            type="checkbox"
            checked={addToToday}
            onChange={(e) => onAddToToday(e.target.checked)}
            className="h-5 w-5 shrink-0 accent-[var(--dl-primary)]"
          />
          Add them as starred tasks for Monday
        </label>
      )}

      <section>
        <h3 className="dl-label mb-2">A word for the week</h3>
        <div className="flex flex-wrap gap-2">
          {words.map((w) => (
            <button
              key={w}
              type="button"
              aria-pressed={w === word}
              onClick={() => onWord(w === word ? "" : w)}
              className={`${CHIP} min-w-16 justify-center ${
                w === word
                  ? "border-[var(--dl-primary)] bg-[var(--dl-primary-soft)] font-semibold text-[var(--dl-ink)]"
                  : "border-[var(--dl-line)] text-[var(--dl-ink-2)]"
              }`}
            >
              {w}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
