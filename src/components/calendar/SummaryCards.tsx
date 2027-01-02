"use client";

import React from "react";
import { ArrowUpRight, Sparkles, X } from "lucide-react";
import { DrawerShell } from "@/components/shared/Drawers";
import { EmptyLine } from "@/components/shared/EmptyLine";
import { formatClock } from "@/lib/schedule";
import { diffDays, formatDayMonth, formatWeekday } from "@/lib/dates";
import { describeDate, type DayItem } from "./shared";

const ROWS = 4;
const UNDATED_ROWS = 3;

const card =
  "dl-card relative flex h-full flex-col !rounded-[28px] p-5 !transition-transform !duration-[350ms] ease-[cubic-bezier(0.23,1,0.32,1)] hover:-translate-y-1 motion-reduce:!transition-none motion-reduce:hover:translate-y-0";
/** Covers the card, so the whole of it opens the details; what sits above it stays pressable. */
const cover = "absolute inset-0 z-0 cursor-pointer rounded-[28px]";

/** "Tomorrow, 10:00", "Saturday", "13 Jan, 09:30". */
export function soon(today: string, date: string, startMin?: number) {
  const days = diffDays(today, date);
  const day = days === 1 ? "Tomorrow" : days < 7 ? formatWeekday(date) : formatDayMonth(date);
  return startMin === undefined ? day : `${day}, ${formatClock(startMin)}`;
}

const Bar = ({ tone }: { tone: string }) => (
  <span aria-hidden="true" className="w-[3px] shrink-0 self-stretch rounded-full" style={{ background: `var(--dl-tone-${tone})` }} />
);

const Head = ({ title, note }: { title: string; note: string }) => (
  <div className="mb-3 flex items-start justify-between gap-2">
    <div>
      <h2 className="dl-label">{title}</h2>
      <p className="text-[12px] text-[var(--dl-ink-2)]">{note}</p>
    </div>
    <ArrowUpRight aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--dl-ink-3)]" />
  </div>
);

export function ComingUpCard({
  today,
  coming,
  onOpen,
  onAdd,
}: {
  today: string;
  coming: DayItem[];
  onOpen: () => void;
  onAdd: () => void;
}) {
  return (
    <div className={card}>
      <button type="button" aria-label="Open coming up" onClick={onOpen} className={cover} />
      <Head title="Coming up" note="From every page" />
      {coming.length === 0 && (
        <div className="relative z-10">
          <EmptyLine action={{ label: "Add an event", onClick: onAdd }}>Nothing coming up.</EmptyLine>
        </div>
      )}
      <ul className="pointer-events-none space-y-2.5">
        {coming.slice(0, ROWS).map(({ date, item }) => (
          <li key={item.key} className="flex items-center gap-2.5">
            <Bar tone={item.tone} />
            <div className="min-w-0">
              <div className="truncate text-[13px] font-semibold text-[var(--dl-ink)]">{item.title}</div>
              <div className="text-[11.5px] text-[var(--dl-ink-3)]">{soon(today, date, item.startMin)}</div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function UndatedCard({
  titles,
  onOpen,
  onDragStart,
  onDragEnd,
}: {
  titles: string[];
  onOpen: () => void;
  onDragStart: (e: React.DragEvent, title: string) => void;
  onDragEnd: () => void;
}) {
  return (
    <div className={card}>
      <button type="button" aria-label="Open needs a date" onClick={onOpen} className={cover} />
      <Head
        title="Needs a date"
        note={titles.length ? `${titles.length} waiting · drag one onto a day` : "Everything has a date."}
      />
      <ul className="space-y-2">
        {titles.slice(0, UNDATED_ROWS).map((title) => (
          <li key={title} className="relative z-10">
            <button
              type="button"
              draggable
              onDragStart={(e) => onDragStart(e, title)}
              onDragEnd={onDragEnd}
              onClick={onOpen}
              className="flex w-full cursor-grab items-center gap-2 rounded-2xl bg-[var(--dl-surface-2)] px-3.5 py-2.5 text-left text-[13px] font-medium text-[var(--dl-ink)] hover:ring-1 hover:ring-[var(--dl-primary)] active:cursor-grabbing pointer-coarse:min-h-[44px]"
            >
              <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--dl-primary)]" />
              <span className="truncate">{title}</span>
            </button>
          </li>
        ))}
      </ul>
      {titles.length > UNDATED_ROWS && (
        <p className="mt-2 text-[12px] text-[var(--dl-ink-3)]">and {titles.length - UNDATED_ROWS} more</p>
      )}
    </div>
  );
}

export function ReviewCard({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex h-full min-h-[140px] w-full cursor-pointer flex-col justify-between gap-4 rounded-[28px] bg-gradient-to-br from-[#4a63f0] to-[#5b36c4] p-6 text-left text-white transition-transform duration-[350ms] ease-[cubic-bezier(0.23,1,0.32,1)] hover:-translate-y-1 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
    >
      <Sparkles className="h-5 w-5" />
      <span>
        <span className="block text-[13px] font-semibold">Weekly review</span>
        <span className="dl-font-display mt-1 block text-[26px] leading-tight">See how the week went</span>
      </span>
    </button>
  );
}

export function Sheet({
  open,
  title,
  note,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  note: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <DrawerShell open={open} label={title} width={460} onClose={onClose}>
      <div className="min-h-full space-y-5 bg-[var(--dl-surface)] p-5 sm:p-6">
        <header className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="dl-font-display text-[30px] leading-tight text-[var(--dl-ink)]">{title}</h2>
            <p className="text-[12.5px] text-[var(--dl-ink-2)]">{note}</p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--dl-ink-2)] hover:bg-[var(--dl-surface-2)]"
          >
            <X className="h-[18px] w-[18px]" />
          </button>
        </header>
        {children}
      </div>
    </DrawerShell>
  );
}

/** The next 30 days, grouped by day. A row opens its day. */
export function ComingList({ today, coming, onDay }: { today: string; coming: DayItem[]; onDay: (date: string, key: string) => void }) {
  const days = new Map<string, DayItem[]>();
  for (const entry of coming) {
    if (diffDays(today, entry.date) > 30) continue;
    days.set(entry.date, [...(days.get(entry.date) ?? []), entry]);
  }
  if (!days.size) return <p className="text-[13px] text-[var(--dl-ink-3)]">Nothing in the next 30 days.</p>;
  return (
    <div className="space-y-4">
      {[...days].map(([date, entries]) => (
        <section key={date}>
          <h3 className="dl-eyebrow">{describeDate(date).long}</h3>
          <ul className="mt-1.5 space-y-1">
            {entries.map(({ item }) => (
              <li key={item.key}>
                <button
                  type="button"
                  onClick={() => onDay(date, item.key)}
                  className="flex min-h-[44px] w-full cursor-pointer items-stretch gap-2.5 rounded-xl px-2 py-1.5 text-left hover:bg-[var(--dl-surface-2)]"
                >
                  <Bar tone={item.tone} />
                  <span className="min-w-0 flex-1 self-center text-[13px] font-semibold text-[var(--dl-ink)] [overflow-wrap:anywhere]">
                    {item.title}
                  </span>
                  <span className="self-center text-[11.5px] tabular-nums text-[var(--dl-ink-3)]">
                    {item.startMin === undefined ? "All day" : formatClock(item.startMin)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Each thing without a date, with a day to pick for it. */
export function UndatedList({
  titles,
  date,
  onPick,
}: {
  titles: string[];
  /** The day picked on the calendar, ready in each field. */
  date: string;
  onPick: (title: string, date: string) => void;
}) {
  if (!titles.length) return <p className="text-[13px] text-[var(--dl-ink-3)]">Everything has a date.</p>;
  return (
    <ul className="divide-y divide-[var(--dl-line)]">
      {titles.map((title) => (
        <li key={title} className="py-3">
          <div className="text-[13.5px] font-semibold text-[var(--dl-ink)] [overflow-wrap:anywhere]">{title}</div>
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const to = String(new FormData(e.currentTarget).get("to") ?? "");
              if (to >= "1900-01-01") onPick(title, to);
            }}
          >
            <input
              type="date"
              name="to"
              required
              defaultValue={date}
              aria-label={`Pick a day for ${title}`}
              className="dl-input min-w-0 flex-1 pointer-coarse:min-h-[44px]"
            />
            <button type="submit" className="dl-btn dl-btn-primary h-10 cursor-pointer px-3 text-[12.5px] pointer-coarse:min-h-[44px]">
              Add to day
            </button>
          </form>
        </li>
      ))}
    </ul>
  );
}
