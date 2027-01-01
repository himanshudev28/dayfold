"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { CalItem } from "./shared";

export interface WeekDrag {
  item: CalItem;
  fromDate: string;
  fromMin: number;
  date: string;
  startMin: number;
}

/** A finger has to rest this long to lift an event, so that a swipe still scrolls. */
const HOLD_MS = 350;
const STEP = 15;

/**
 * Dragging a week-view event to another day and time, in quarter hours. Columns
 * are found by their [data-week-col] date. Escape puts the event back.
 */
export function useWeekDrag({
  hourPx,
  firstHour,
  lastHour,
  onDrop,
}: {
  hourPx: number;
  firstHour: number;
  lastHour: number;
  onDrop: (drag: WeekDrag) => void;
}) {
  const [drag, setDrag] = useState<WeekDrag | null>(null);
  const live = useRef<WeekDrag | null>(null);
  const press = useRef<{ x: number; y: number; base: WeekDrag; lifted: boolean; touch: boolean } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  /** The click that follows a drag must not open the day. */
  const dragged = useRef(false);

  const show = (next: WeekDrag | null) => {
    live.current = next;
    setDrag(next);
  };
  const end = useCallback(() => {
    window.clearTimeout(timer.current);
    press.current = null;
    live.current = null;
    setDrag(null);
  }, []);

  useEffect(() => end, [end]);

  useEffect(() => {
    if (!drag) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      end();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [drag, end]);

  /* A lifted event must not scroll the page. The listener is there from the start,
     as a browser may ignore one added in the middle of a touch. */
  const holdStill = useCallback((node: HTMLElement | null) => {
    if (!node) return;
    const stop = (e: TouchEvent) => press.current?.lifted && e.preventDefault();
    node.addEventListener("touchmove", stop, { passive: false });
    return () => node.removeEventListener("touchmove", stop);
  }, []);

  const handlers = (item: CalItem, date: string, startMin: number) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      dragged.current = false;
      const base = { item, fromDate: date, fromMin: startMin, date, startMin };
      const touch = e.pointerType === "touch";
      press.current = { x: e.clientX, y: e.clientY, base, lifted: !touch, touch };
      e.currentTarget.setPointerCapture(e.pointerId);
      if (touch) {
        timer.current = window.setTimeout(() => {
          if (!press.current) return;
          press.current.lifted = true;
          show(base);
        }, HOLD_MS);
      }
    },
    onPointerMove: (e: React.PointerEvent) => {
      const p = press.current;
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      if (!live.current) {
        if (Math.hypot(dx, dy) < (p.touch ? 8 : 4)) return;
        // A finger that moves before the hold is over is scrolling
        if (!p.lifted) return end();
      }
      const column = [...document.querySelectorAll<HTMLElement>("[data-week-col]")].find((el) => {
        const r = el.getBoundingClientRect();
        return e.clientX >= r.left && e.clientX < r.right;
      });
      const moved = Math.round(((dy / hourPx) * 60) / STEP) * STEP;
      const to = moved
        ? Math.max(firstHour * 60, Math.min(lastHour * 60 - STEP, Math.round((p.base.fromMin + moved) / STEP) * STEP))
        : p.base.fromMin;
      show({ ...p.base, date: column?.dataset.weekCol ?? live.current?.date ?? p.base.date, startMin: to });
    },
    onPointerUp: () => {
      const done = live.current;
      end();
      if (!done) return;
      dragged.current = true;
      if (done.date !== done.fromDate || done.startMin !== done.fromMin) onDrop(done);
    },
    onPointerCancel: end,
  });

  return { drag, handlers, holdStill, wasDragged: () => dragged.current };
}
