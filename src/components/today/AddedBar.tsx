"use client";

import React, { useCallback, useEffect, useRef } from "react";

export const ADDED_BAR_MS = 10_000;

/**
 * "2 added." with View and Undo. It leaves after ten seconds, and waits while the
 * pointer or the keyboard is on it. It never scrolls the page to itself.
 */
export function AddedBar({
  text,
  onView,
  onUndo,
  onDone,
}: {
  text: string;
  onView: () => void;
  onUndo: () => void;
  onDone: () => void;
}) {
  const left = useRef(ADDED_BAR_MS);
  const since = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const held = useRef({ pointer: false, focus: false });
  const done = useRef(onDone);
  done.current = onDone;

  const pause = useCallback(() => {
    if (timer.current === undefined) return;
    clearTimeout(timer.current);
    timer.current = undefined;
    left.current -= Date.now() - since.current;
  }, []);
  const run = useCallback(() => {
    if (timer.current !== undefined || held.current.pointer || held.current.focus) return;
    since.current = Date.now();
    timer.current = setTimeout(() => done.current(), Math.max(0, left.current));
  }, []);
  const hold = (what: "pointer" | "focus", on: boolean) => {
    held.current[what] = on;
    if (on) pause();
    else run();
  };

  useEffect(() => {
    run();
    return pause;
  }, [run, pause]);

  return (
    <div
      className="dl-added"
      onPointerEnter={() => hold("pointer", true)}
      onPointerLeave={() => hold("pointer", false)}
      onFocus={() => hold("focus", true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) hold("focus", false);
      }}
    >
      <span className="min-w-0 flex-1">{text}</span>
      <button type="button" className="dl-added-act" onClick={onView}>
        View
      </button>
      <button type="button" className="dl-added-act" onClick={onUndo}>
        Undo
      </button>
    </div>
  );
}
