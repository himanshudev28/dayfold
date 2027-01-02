"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { announce } from "@/components/shared/announce";
import { keyStart } from "@/lib/plan/actions";
import { freeIn, rowsFor, type BandLayout } from "@/lib/plan/bands";
import { formatClock } from "@/lib/schedule";
import type { ScheduleBlock, TaskItem } from "@/lib/types";
import { BandRow } from "./BandRow";
import { ToPlan } from "./ToPlan";
import { useBlockDrag } from "./useBlockDrag";

/** Before the rows have been measured: a guess, never seen. */
const GUESS_PX: Record<BandLayout, number> = { desktop: 900, phone: 318 };
const NAMES = ["Morning", "Afternoon", "Evening"];

const nameOf = (from: number) => NAMES[from >= 18 * 60 ? 2 : from >= 12 * 60 ? 1 : 0];

export interface BandsProps {
  layout: BandLayout;
  blocks: ScheduleBlock[];
  events: ScheduleBlock[];
  tasks: TaskItem[];
  nowMin: number;
  nowLabel: string;
  currentId?: string;
  /** Moves a block; false when it did not move. */
  onMove: (id: string, startMin: number) => boolean;
  /** Puts a task on the day; false when it did not. */
  onPlace: (task: TaskItem, startMin: number) => boolean;
  startsFor: (durationMin: number) => number[];
  onRemove: (id: string) => void;
  onOpen: (id: string) => void;
  /** Absent while the Calendar page is hidden: an event is then only shown. */
  onOpenEvent?: () => void;
}

/** The chips to plan and the three bands of the day (six rows on a phone). */
export function DayBands(props: BandsProps) {
  const { layout, blocks, events, tasks, nowMin } = props;
  const rootRef = useRef<HTMLDivElement>(null);
  const rows = rowsFor([...blocks, ...events], layout);
  const size = layout === "phone" ? 180 : 360;
  const eventIds = new Set(events.map((e) => e.id));
  const [menuFor, setMenuFor] = useState<string | null>(null);

  const [measured, setMeasured] = useState(0);
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof ResizeObserver === "undefined") return;
    const read = () => setMeasured(root.querySelector<HTMLElement>("[data-lane]")?.clientWidth ?? 0);
    read();
    const watch = new ResizeObserver(read);
    watch.observe(root);
    return () => watch.disconnect();
  }, [layout]);

  // Blocks pop in once: a later move must not play it again
  const [entering, setEntering] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setEntering(false), 1200);
    return () => window.clearTimeout(timer);
  }, []);

  // A block that changes row is drawn anew there; focus goes with it
  const focusRef = useRef<string | null>(null);
  useLayoutEffect(() => {
    const id = focusRef.current;
    if (!id) return;
    // The block may be drawn a render later: keep asking until it is there
    const el = rootRef.current?.querySelector<HTMLElement>(`[data-block="${CSS.escape(id)}"]`);
    if (!el) return;
    focusRef.current = null;
    el.focus();
  });

  const titleOf = (id: string) => blocks.find((b) => b.id === id)?.title ?? "Block";
  const move = (id: string, startMin: number) => {
    const moved = props.onMove(id, startMin);
    if (moved) announce(`${titleOf(id)} moved to ${formatClock(startMin)}`);
    return moved;
  };
  const place = (task: TaskItem, startMin: number) => {
    setMenuFor(null);
    // The chip goes; focus lands on the block it became
    if (!props.onPlace(task, startMin)) return;
    focusRef.current = `plan-${task.id}`;
    announce(`${task.title} placed at ${formatClock(startMin)}`);
  };

  const { preview, bind, dragging } = useBlockDrag({
    rootRef,
    rows,
    rowEls: () =>
      [...(rootRef.current?.querySelectorAll<HTMLElement>("[data-row]") ?? [])].map((row) => ({
        row,
        lane: row.querySelector<HTMLElement>("[data-lane]")!,
      })),
    onDrop: (item, start) => {
      if (item.kind === "block") move(item.id, start);
      else {
        const task = tasks.find((t) => t.id === item.id);
        if (task) place(task, start);
      }
    },
    onTap: (item) => (item.kind === "block" ? props.onOpen(item.id) : setMenuFor(item.id)),
  });

  const onKey = (e: React.KeyboardEvent, block: ScheduleBlock) => {
    // Cmd+Left is the browser's Back, Ctrl+Backspace deletes a word: not ours
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    // No key edits a block that is being held
    if (dragging()) {
      if (e.key !== "Tab") e.preventDefault();
      return;
    }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      props.onOpen(block.id);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      props.onRemove(block.id);
    } else if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      const to = keyStart(block, e.key, size);
      if (to !== null && move(block.id, to)) focusRef.current = block.id;
    }
  };

  return (
    <div ref={rootRef} className="select-none">
      <ToPlan
        tasks={tasks}
        preview={preview}
        bind={bind}
        openId={menuFor}
        setOpenId={setMenuFor}
        startsFor={props.startsFor}
        onPlace={place}
      />
      <div className="mt-4 space-y-3">
        {rows.map((row) => (
          <BandRow
            key={row.to}
            name={nameOf(row.to - size)}
            row={row}
            width={measured || GUESS_PX[layout]}
            // What is left of the row, not what went by unused
            free={freeIn([...blocks, ...events], { from: Math.min(row.to, Math.max(row.from, nowMin)), to: row.to })}
            nowMin={nowMin}
            nowLabel={props.nowLabel}
            eventIds={eventIds}
            currentId={props.currentId}
            entering={entering}
            preview={preview}
            bind={bind}
            onKey={onKey}
            onOpen={props.onOpen}
            onOpenEvent={props.onOpenEvent}
          />
        ))}
      </div>
    </div>
  );
}

