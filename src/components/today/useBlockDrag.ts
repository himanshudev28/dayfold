"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { latestStart } from "@/lib/plan/actions";
import { pointToMinute, type Row } from "@/lib/plan/bands";

const DRAG_THRESHOLD_PX = 5;
// Touch: a swipe scrolls, a short still press picks the block up
const HOLD_MS = 250;
const HOLD_TOLERANCE_PX = 8;
const EDGE_PX = 56;
/** How far from the rows a chip may be let go and still land on one. */
const SLACK_PX = 24;

export interface DragItem {
  id: string;
  kind: "block" | "chip";
  /** Null for a chip, which is not on the day yet. */
  startMin: number | null;
  durationMin: number;
}

export interface DragPreview {
  item: DragItem;
  /** Where it would land; null when it would not. */
  start: number | null;
  row: number;
  moved: boolean;
  lifted: boolean;
}

interface Live {
  /** The one pointer that is dragging; others are ignored. */
  pointerId: number;
  preview: DragPreview;
  el: HTMLElement;
  startX: number;
  startY: number;
  x: number;
  y: number;
  /** From the left of the block's start to where it was taken hold of. */
  grabDx: number;
  main: HTMLElement | null;
  scrollAt: number;
}

interface Options {
  rootRef: React.RefObject<HTMLElement | null>;
  rows: Row[];
  /** The elements of the rows, in the order of `rows`: the whole row, and its lane. */
  rowEls: () => { row: HTMLElement; lane: HTMLElement }[];
  onDrop: (item: DragItem, start: number) => void;
  onTap: (item: DragItem) => void;
}

/**
 * Dragging blocks and chips over the rows: the row from the pointer's height, the
 * minute from how far along it is. Mouse drags at once; a finger holds first.
 */
export function useBlockDrag(options: Options) {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const [preview, setPreview] = useState<DragPreview | null>(null);
  const liveRef = useRef<Live | null>(null);
  // A finger that is down but has not yet picked anything up
  const holdRef = useRef<{ id: string; x: number; y: number; timer: number } | null>(null);
  const frameRef = useRef(0);
  const endRef = useRef<(commit: boolean) => void>(() => {});

  const cancelHold = () => {
    if (!holdRef.current) return;
    window.clearTimeout(holdRef.current.timer);
    holdRef.current = null;
  };

  /** Where the pointer now points, from the rows as they are on screen. */
  const target = (live: Live): { row: number; start: number | null } => {
    const { rows, rowEls } = optionsRef.current;
    const { item } = live.preview;
    const els = rowEls();
    const rects = els.map((e) => e.row.getBoundingClientRect());
    if (!rects.length) return { row: 0, start: null };
    const away = (r: DOMRect) => Math.max(r.top - live.y, 0, live.y - r.bottom);
    const row = rects.reduce((best, r, i) => (away(r) < away(rects[best]) ? i : best), 0);
    const lane = els[row].lane.getBoundingClientRect();
    if (
      item.kind === "chip" &&
      (away(rects[row]) > SLACK_PX || live.x < lane.left - SLACK_PX || live.x > lane.right + SLACK_PX)
    ) {
      return { row, start: null };
    }
    const minute = pointToMinute(rows[row], live.x - live.grabDx - lane.left, lane.width);
    return { row, start: Math.min(minute, latestStart(item.durationMin, item.startMin ?? 0)) };
  };

  /** Follows the pointer with the element, and redraws only when the landing place changes. */
  const follow = () => {
    const live = liveRef.current;
    if (!live?.preview.moved) return;
    const scrolled = (live.main?.scrollTop ?? 0) - live.scrollAt;
    live.el.style.transform = `translate(${live.x - live.startX}px, ${live.y - live.startY + scrolled}px)`;
    const next = target(live);
    if (next.row !== live.preview.row || next.start !== live.preview.start) {
      live.preview = { ...live.preview, ...next };
    }
    setPreview(live.preview);
  };

  /** Near the top or bottom of the page, it scrolls by itself. */
  const edgeScroll = () => {
    const live = liveRef.current;
    const main = live?.main;
    if (!live || !main) return;
    if (live.preview.moved) {
      const view = main.getBoundingClientRect();
      const nav = document.querySelector('nav[aria-label="Mobile navigation"]')?.getBoundingClientRect();
      const bottom = Math.min(view.bottom, nav?.height ? nav.top : view.bottom);
      const into = live.y < view.top + EDGE_PX ? live.y - view.top - EDGE_PX : Math.max(0, live.y - bottom + EDGE_PX);
      if (into) {
        const before = main.scrollTop;
        main.scrollTop += Math.sign(into) * Math.ceil(Math.min(Math.abs(into), EDGE_PX) / 4);
        if (main.scrollTop !== before) follow();
      }
    }
    frameRef.current = requestAnimationFrame(edgeScroll);
  };

  const start = (
    handle: HTMLElement,
    pointerId: number,
    at: { x: number; y: number },
    item: DragItem,
    lifted: boolean,
  ) => {
    const el = handle.closest<HTMLElement>("[data-drag-box]");
    if (liveRef.current || !el || !handle.isConnected) return;
    const { rows, rowEls } = optionsRef.current;
    let grabDx = 8;
    let row = 0;
    if (item.startMin !== null) {
      const min = item.startMin;
      row = Math.max(0, rows.findIndex((r) => min >= r.from && min < r.to));
      const lane = rowEls()[row]?.lane.getBoundingClientRect();
      if (lane) grabDx = at.x - lane.left - ((min - rows[row].from) / (rows[row].to - rows[row].from)) * lane.width;
    }
    const main = handle.closest<HTMLElement>("main");
    liveRef.current = {
      pointerId,
      el,
      startX: at.x,
      startY: at.y,
      x: at.x,
      y: at.y,
      grabDx,
      main,
      scrollAt: main?.scrollTop ?? 0,
      preview: { item, start: item.startMin, row, moved: false, lifted },
    };
    handle.setPointerCapture(pointerId);
    if (lifted) setPreview(liveRef.current.preview);
    frameRef.current = requestAnimationFrame(edgeScroll);
  };

  const end = (commit: boolean) => {
    const live = liveRef.current;
    if (!live) return;
    liveRef.current = null;
    cancelAnimationFrame(frameRef.current);
    live.el.style.transform = "";
    setPreview(null);
    if (!commit) return;
    const { item, moved, lifted, start: to } = live.preview;
    // A block held and put back down where it was is not a tap
    if (!moved) {
      if (!lifted) optionsRef.current.onTap(item);
    } else if (to !== null && to !== item.startMin) optionsRef.current.onDrop(item, to);
  };
  endRef.current = end;

  // A block removed or drawn in another row mid-drag takes its pointer events with it
  useLayoutEffect(() => {
    if (liveRef.current && !liveRef.current.el.isConnected) endRef.current(false);
  });

  // Once something is picked up the page must stop scrolling under the finger.
  // React's touch listeners are passive, so this one is added by hand.
  useEffect(() => {
    const root = optionsRef.current.rootRef.current;
    const stopScroll = (e: TouchEvent) => {
      if (liveRef.current?.preview.lifted && e.cancelable) e.preventDefault();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !liveRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      endRef.current(false);
    };
    root?.addEventListener("touchmove", stopScroll, { passive: false });
    window.addEventListener("keydown", escape, true);
    return () => {
      root?.removeEventListener("touchmove", stopScroll);
      window.removeEventListener("keydown", escape, true);
      cancelHold();
      cancelAnimationFrame(frameRef.current);
    };
  }, []);

  const bind = (item: DragItem) => ({
    onPointerDown(e: React.PointerEvent<HTMLElement>) {
      if (e.button !== 0 || liveRef.current) return;
      const { currentTarget: handle, pointerId, clientX: x, clientY: y } = e;
      if (e.pointerType === "mouse") {
        start(handle, pointerId, { x, y }, item, false);
        return;
      }
      cancelHold();
      holdRef.current = {
        id: item.id,
        x,
        y,
        timer: window.setTimeout(() => {
          holdRef.current = null;
          start(handle, pointerId, { x, y }, item, true);
        }, HOLD_MS),
      };
    },
    onPointerMove(e: React.PointerEvent<HTMLElement>) {
      const hold = holdRef.current;
      if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > HOLD_TOLERANCE_PX) cancelHold();
      const live = liveRef.current;
      if (!live || live.pointerId !== e.pointerId || live.preview.item.id !== item.id) return;
      live.x = e.clientX;
      live.y = e.clientY;
      if (!live.preview.moved) {
        if (Math.hypot(live.x - live.startX, live.y - live.startY) <= DRAG_THRESHOLD_PX) return;
        live.preview = { ...live.preview, moved: true };
      }
      follow();
    },
    onPointerUp(e: React.PointerEvent<HTMLElement>) {
      // Lifted before the hold ran out: a tap
      if (holdRef.current?.id === item.id) {
        cancelHold();
        optionsRef.current.onTap(item);
        return;
      }
      if (liveRef.current?.pointerId === e.pointerId) end(true);
    },
    onPointerCancel(e: React.PointerEvent<HTMLElement>) {
      cancelHold();
      if (liveRef.current?.pointerId === e.pointerId) end(false);
    },
    onLostPointerCapture(e: React.PointerEvent<HTMLElement>) {
      if (liveRef.current?.pointerId === e.pointerId) end(false);
    },
    // A long press must lift the block, not open the system menu
    onContextMenu(e: React.MouseEvent) {
      if (holdRef.current || liveRef.current) e.preventDefault();
    },
  });

  const dragging = () => liveRef.current !== null;

  return { preview, bind, dragging };
}
