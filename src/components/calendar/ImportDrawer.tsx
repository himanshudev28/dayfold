"use client";

import React, { useState } from "react";
import { MAX_ICS_BYTES, MAX_ICS_EVENTS, newEvents, parseIcs, type IcsResult } from "@/lib/ics";
import { formatDayMonth } from "@/lib/dates";
import type { CalendarEvent } from "@/lib/types";
import { Sheet } from "./SummaryCards";

const LISTED = 8;

/** "Bring in a calendar file": choose, see what will happen, then add. The file never leaves the device. */
export function ImportDrawer({
  open,
  today,
  existing,
  onAdd,
  onClose,
}: {
  open: boolean;
  today: string;
  existing: CalendarEvent[];
  onAdd: (events: ReturnType<typeof newEvents>) => void;
  onClose: () => void;
}) {
  const [read, setRead] = useState<{ name: string; result: IcsResult } | null>(null);
  const [problem, setProblem] = useState("");
  const close = () => {
    setRead(null);
    setProblem("");
    onClose();
  };
  const take = async (file: File | undefined) => {
    if (!file) return;
    setRead(null);
    if (file.size > MAX_ICS_BYTES) return setProblem("That file is over 2 MB, which is too large to bring in.");
    try {
      // With what is there passed in, those take no room under the limit
      const result = parseIcs(await file.text(), today, existing);
      const found = result.events.length + result.skipped + result.duplicates > 0;
      setProblem(found ? "" : "No events were found in that file.");
      if (found) setRead({ name: file.name, result });
    } catch {
      setProblem("That file could not be read.");
    }
  };
  const fresh = read ? newEvents(read.result.events, existing) : [];
  const there = read ? read.result.duplicates + read.result.events.length - fresh.length : 0;

  return (
    <Sheet open={open} title="Bring in a calendar file" note="An .ics file. It is read on this device only." onClose={close}>
      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void take(e.dataTransfer.files[0]);
        }}
        className="flex min-h-[96px] cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-[var(--dl-line)] bg-[var(--dl-surface-2)] p-4 text-center text-[13px] font-semibold text-[var(--dl-ink)] focus-within:outline focus-within:outline-2 focus-within:outline-[var(--dl-primary)]"
      >
        {read ? `Choose another file` : "Choose a file, or drop it here"}
        <input
          type="file"
          accept=".ics,text/calendar"
          aria-label="Calendar file"
          className="sr-only"
          onChange={(e) => {
            void take(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      {problem && (
        <p role="alert" className="text-[13px] font-medium text-[var(--dl-coral)]">
          {problem}
        </p>
      )}
      {read && (
        <div className="space-y-3">
          <p role="status" className="text-[13px] text-[var(--dl-ink)] [overflow-wrap:anywhere]">
            <strong>{read.name}</strong>: {fresh.length} to add, {read.result.skipped + there} skipped,{" "}
            {read.result.simplified} simplified.
          </p>
          <ul className="space-y-1 text-[12px] text-[var(--dl-ink-2)]">
            {there > 0 && <li>{there} already in your calendar.</li>}
            {read.result.skipped > 0 && <li>{read.result.skipped} cancelled, unreadable or over the limit.</li>}
            {read.result.simplified > 0 && (
              <li>Only weekly repeats are kept, each on one day; other repeats and long events are cut to one.</li>
            )}
            {read.result.capped && <li>Only {MAX_ICS_EVENTS} events are brought in at a time. Choose the file again for the rest.</li>}
          </ul>
          <ul className="divide-y divide-[var(--dl-line)]">
            {fresh.slice(0, LISTED).map((e, i) => (
              <li key={i} className="flex justify-between gap-3 py-2 text-[12.5px]">
                <span className="min-w-0 font-semibold text-[var(--dl-ink)] [overflow-wrap:anywhere]">{e.title}</span>
                <span className="shrink-0 text-[var(--dl-ink-3)]">
                  {formatDayMonth(e.date)} {e.date.slice(0, 4)}
                  {e.time && `, ${e.time}`}
                </span>
              </li>
            ))}
          </ul>
          {fresh.length > LISTED && <p className="text-[12px] text-[var(--dl-ink-3)]">and {fresh.length - LISTED} more</p>}
          <button
            type="button"
            disabled={!fresh.length}
            onClick={() => {
              onAdd(fresh);
              close();
            }}
            className="dl-btn-primary h-11 w-full cursor-pointer rounded-full text-[13.5px] font-semibold disabled:cursor-not-allowed disabled:opacity-50"
          >
            {fresh.length ? `Add ${fresh.length} ${fresh.length === 1 ? "event" : "events"}` : "Nothing new to add"}
          </button>
        </div>
      )}
    </Sheet>
  );
}
