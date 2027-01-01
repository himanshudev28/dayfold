"use client";

import React, { useEffect, useRef, useState } from "react";
import { ArrowUp } from "lucide-react";
import { scrollBehavior } from "@/components/shared/announce";
import { CAPTURE_EXAMPLES, applyCapture, readCapture, splitCapture, undoCapture, type CaptureItem, type CaptureUndo } from "@/lib/capture";
import { addPages } from "@/lib/extras";
import { receipt } from "@/lib/quickAdd";
import { formatTimeHHMM, newId, usePlanner } from "@/lib/store";
import type { PlannerState } from "@/lib/types";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { useNow } from "@/lib/useNow";
import { AddedBar } from "./AddedBar";

const EXAMPLE_MS = 4100;
const SPOKEN_AFTER_MS = 400;

const countPages = (state: PlannerState, date: string, pages: number): PlannerState => ({
  ...state,
  extras: addPages(state.extras, date, pages),
});

const minutesOf = (at: Date) => at.getHours() * 60 + at.getMinutes();

interface Added {
  seq: number;
  text: string;
  open: ReturnType<typeof receipt>["open"];
  undo: CaptureUndo;
}

/** The "type it" box along the bottom of the hero, with what the line will become above it. */
export function HeroCapture() {
  const { state, change, owner, mode, todayKey, setActiveView, setNotesDrawerOpen } = usePlanner();
  const [text, setText] = useState("");
  const [asOne, setAsOne] = useState(false);
  const [focused, setFocused] = useState(false);
  const [example, setExample] = useState(0);
  /** What Enter could not add, with why; shown while the line is still that. */
  const [refused, setRefused] = useState<{ text: string; items: CaptureItem[] } | null>(null);
  const [added, setAdded] = useState<Added | null>(null);
  const [spoken, setSpoken] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const seq = useRef(0);
  const ownerNow = useRef(owner);
  ownerNow.current = owner;

  const off = mode === "loading";
  const now = useNow(60 * 1000);
  const noBook = !state.books.some((b) => b.status === "reading");
  const items =
    refused && refused.text === text
      ? refused.items
      : readCapture(text, todayKey, minutesOf(now), { asOne, noBook });
  const split = text.includes(",") || text.includes(";") ? splitCapture(text.trim(), todayKey, minutesOf(now)).length > 1 : false;

  const still = useMediaQuery("(prefers-reduced-motion: reduce)");
  const rotating = !still && !focused && !text && !off;
  useEffect(() => {
    if (!rotating) return;
    const timer = setInterval(() => setExample((i) => (i + 1) % CAPTURE_EXAMPLES.length), EXAMPLE_MS);
    return () => clearInterval(timer);
  }, [rotating]);

  // A screen reader hears the chips once the typing pauses
  const heard = items.map((item) => item.chip ?? item.message).join(". ");
  useEffect(() => {
    const timer = setTimeout(() => setSpoken(heard), SPOKEN_AFTER_MS);
    return () => clearTimeout(timer);
  }, [heard]);

  // The box sits low in a tall hero, and a phone's keyboard covers that
  useEffect(() => {
    const view = window.visualViewport;
    if (!focused || !view) return;
    const show = () => root.current?.scrollIntoView({ behavior: scrollBehavior(), block: "center" });
    view.addEventListener("resize", show);
    return () => view.removeEventListener("resize", show);
  }, [focused]);

  const type = (value: string) => {
    setText(value);
    if (!value) setAsOne(false);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (off || !text.trim()) return;
    const at = new Date();
    let result: ReturnType<typeof applyCapture> | undefined;
    // Made again under another lead, the parts keep the ids they have on screen
    const ids: string[] = [];
    change((s) => {
      let made = 0;
      const parts = readCapture(text, s.currentDate, minutesOf(at), {
        asOne,
        noBook: !s.books.some((b) => b.status === "reading"),
      });
      result = applyCapture(s, parts, {
        newId: (prefix) => (ids[made++] ??= newId(prefix)),
        at: formatTimeHHMM(at),
        planner: owner,
        countPages,
      });
      return result.added.length ? result.state : null;
    });
    if (!result) return;
    const rest = result.left.map((item) => item.text).join("; ");
    setRefused(rest ? { text: rest, items: result.left } : null);
    type(rest);
    const first = result.added[0]?.read;
    if (!first || first.kind === "needs-input") return;
    const said = receipt(first, todayKey);
    setAdded({
      seq: ++seq.current,
      text: `${result.added.length} added. ${said.text}`,
      open: said.open,
      undo: result.undo,
    });
  };

  const view = () => {
    if (!added) return;
    setAdded(null);
    if (added.open === "notes") return setNotesDrawerOpen(true);
    if (added.open !== "today") return setActiveView(added.open);
    const list = document.getElementById("today-list");
    list?.scrollIntoView({ behavior: scrollBehavior(), block: "center" });
    list?.focus({ preventScroll: true });
  };

  const undo = () => {
    if (!added) return;
    change((s) => undoCapture(s, added.undo, ownerNow.current));
    setAdded(null);
    // Not on a touch screen, where it would bring the keyboard up
    if (window.matchMedia("(pointer: fine)").matches) input.current?.focus({ preventScroll: true });
  };

  return (
    <div ref={root} data-no-burst className="relative min-w-0 flex-1 cursor-auto">
      {/* Laid over the scene, so the box never moves under the typing finger */}
      <div className="dl-above">
        <div role="status">
          {added && <AddedBar key={added.seq} text={added.text} onView={view} onUndo={undo} onDone={() => setAdded(null)} />}
        </div>
        {items.length > 0 && (
          <div className="dl-chips">
            <ul className="contents" aria-label="What will be added">
              {items.map((item, i) => (
                <li key={i} className="dl-cchip" data-needs={item.message ? "" : undefined}>
                  {item.chip ?? item.message}
                </li>
              ))}
            </ul>
            {split && (
              <button type="button" className="dl-cchip dl-cchip-act" aria-pressed={asOne} onClick={() => setAsOne(!asOne)}>
                Keep as one
              </button>
            )}
          </div>
        )}
      </div>
      <p className="sr-only" aria-live="polite">
        {spoken}
      </p>

      <form onSubmit={submit} className="dl-capture" data-off={off ? "" : undefined}>
        <div className="relative h-full min-w-0 flex-1">
          <input
            ref={input}
            id="capture-box"
            type="text"
            aria-label="Type it: a task, an event, money, water and more"
            value={text}
            disabled={off}
            autoComplete="off"
            enterKeyHint="done"
            onChange={(e) => type(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onKeyDown={(e) => {
              if (e.key !== "Escape" || !text) return;
              e.preventDefault();
              e.stopPropagation();
              type("");
              setRefused(null);
            }}
            className="dl-capture-input"
          />
          {!text && (
            <span aria-hidden="true" className="dl-capture-example">
              <span key={example} className={example || rotating ? "dl-capture-swap" : undefined}>
                {off ? "Loading your planner" : CAPTURE_EXAMPLES[example]}
              </span>
            </span>
          )}
        </div>
        {text.trim() && (
          <button type="submit" aria-label="Add" className="dl-capture-send">
            <ArrowUp className="h-5 w-5" strokeWidth={2.4} />
          </button>
        )}
      </form>
    </div>
  );
}
