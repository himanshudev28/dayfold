"use client";

import React, { useEffect, useRef, useState } from "react";
import { Clock3 } from "lucide-react";
import { planMinutes } from "@/lib/plan/planDay";
import { formatClock, formatDuration } from "@/lib/schedule";
import type { TaskItem } from "@/lib/types";
import type { DragItem, DragPreview } from "./useBlockDrag";

const FIRST_SHOWN = 3;

interface Props {
  tasks: TaskItem[];
  preview: DragPreview | null;
  bind: (item: DragItem) => React.DOMAttributes<HTMLElement>;
  openId: string | null;
  setOpenId: (id: string | null) => void;
  /** The start times offered for a block of this many minutes. */
  startsFor: (durationMin: number) => number[];
  onPlace: (task: TaskItem, startMin: number) => void;
}

/** The menu of free times for one task. Arrows move, Escape closes and gives focus back. */
function PlaceMenu({ task, starts, onPick, onClose }: {
  task: TaskItem;
  starts: number[];
  onPick: (startMin: number) => void;
  onClose: (refocus: boolean) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    const outside = (e: PointerEvent) => {
      if (!ref.current?.parentElement?.contains(e.target as Node)) close.current(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const items = [...(ref.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[e.key];
    if (to !== undefined) {
      e.preventDefault();
      items[(to + items.length) % items.length]?.focus();
    } else if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      e.stopPropagation();
      onClose(true);
    }
  };

  return (
    <div ref={ref} role="menu" aria-label={`Place ${task.title} at`} onKeyDown={onKeyDown} className="dl-menu dl-scroll">
      {starts.map((at, i) => (
        <button key={at} type="button" role="menuitem" tabIndex={-1} onClick={() => onPick(at)} className="dl-menu-item">
          <span className="tabular-nums">{formatClock(at)}</span>
          {i === 0 && <span className="text-[11px] text-[var(--dl-ink-3)]">next free</span>}
        </button>
      ))}
      {starts.length === 0 && (
        <button type="button" role="menuitem" tabIndex={-1} onClick={() => onClose(true)} className="dl-menu-item">
          No free time left today
        </button>
      )}
    </div>
  );
}

/** Open tasks that have no block yet, as chips to drag onto a row or place from a menu. */
export function ToPlan({ tasks, preview, bind, openId, setOpenId, startsFor, onPlace }: Props) {
  const [all, setAll] = useState(false);
  if (!tasks.length) return null;
  const shown = all ? tasks : tasks.slice(0, FIRST_SHOWN);
  const more = tasks.length - FIRST_SHOWN;

  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <span className="text-[12.5px] font-semibold text-[var(--dl-ink-2)]">{tasks.length} to plan</span>
      {shown.map((task) => {
        const minutes = planMinutes(task.duration);
        const drag = preview?.item.id === task.id ? preview : null;
        const open = openId === task.id;
        return (
          <div
            key={task.id}
            data-drag-box
            data-chip={task.id}
            className={`relative flex max-w-full items-stretch rounded-full border border-[var(--dl-line)] bg-[var(--dl-surface-2)] ${
              drag ? "dl-lifted z-30" : open ? "z-30" : ""
            }`}
          >
            {drag?.moved && drag.start !== null && (
              <span data-testid="drag-time" className="dl-timepill">
                {formatClock(drag.start)}–{formatClock(drag.start + minutes)}
              </span>
            )}
            <div
              {...bind({ id: task.id, kind: "chip", startMin: null, durationMin: minutes })}
              className="flex min-h-9 min-w-0 cursor-grab touch-manipulation items-center gap-1.5 pr-1 pl-3.5 select-none pointer-coarse:min-h-[44px] [-webkit-touch-callout:none]"
            >
              <span className="max-w-[180px] truncate text-[13px] font-medium text-[var(--dl-ink)]">{task.title}</span>
              <span className="text-[11.5px] text-[var(--dl-ink-3)] tabular-nums">{formatDuration(minutes)}</span>
            </div>
            <button
              type="button"
              data-place={task.id}
              aria-haspopup="menu"
              aria-expanded={open}
              aria-label={`Place ${task.title} at...`}
              title="Place at..."
              onClick={() => setOpenId(open ? null : task.id)}
              className="flex w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--dl-ink-2)] hover:bg-[var(--dl-primary-soft)] hover:text-[var(--dl-primary)] pointer-coarse:w-11"
            >
              <Clock3 aria-hidden="true" className="h-4 w-4" />
            </button>
            {open && (
              <PlaceMenu
                task={task}
                starts={startsFor(minutes)}
                onPick={(at) => onPlace(task, at)}
                onClose={(refocus) => {
                  setOpenId(null);
                  if (refocus) document.querySelector<HTMLElement>(`[data-place="${CSS.escape(task.id)}"]`)?.focus();
                }}
              />
            )}
          </div>
        );
      })}
      {more > 0 && (
        <button
          type="button"
          onClick={() => setAll(!all)}
          aria-expanded={all}
          className="min-h-9 cursor-pointer rounded-full px-3 text-[12.5px] font-semibold text-[var(--dl-primary)] hover:bg-[var(--dl-primary-soft)] pointer-coarse:min-h-[44px]"
        >
          {all ? "Show fewer" : `${more} more`}
        </button>
      )}
    </div>
  );
}
