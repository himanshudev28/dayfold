"use client";

import React, { useState } from "react";
import { ArrowUpRight, Check, ChevronDown, ChevronLeft, ChevronRight, MapPin, X } from "lucide-react";
import { DrawerShell } from "@/components/shared/Drawers";
import { DeleteButton } from "@/components/shared/DeleteButton";
import { formatClock } from "@/lib/schedule";
import { addDays } from "@/lib/dates";
import type { CalendarEvent } from "@/lib/types";
import { CATEGORIES, describeDate, timeChoices, type CalItem, type Category } from "./shared";

export interface NewEntry {
  title: string;
  category: Category;
  kind: "event" | "task";
  time?: string;
  weekly: boolean;
}

export interface DayActions {
  /** The stored event behind a row, where it may be changed; else undefined. */
  eventOf: (item: CalItem) => CalendarEvent | undefined;
  deletable: (item: CalItem) => boolean;
  onDelete: (item: CalItem) => void;
  onToggle: (e: React.MouseEvent, item: CalItem) => void;
  onEdit: (item: CalItem) => void;
  onMove: (item: CalItem, date: string, time: string | undefined) => void;
  onWeekly: (item: CalItem, weekly: boolean) => void;
  onOpenToday: () => void;
}

const dayTitle = () => document.getElementById("cal-day");
const field = "dl-input mt-1 block w-full pointer-coarse:min-h-[44px]";
const pill =
  "dl-btn dl-btn-ghost h-9 cursor-pointer rounded-full px-3 text-[12.5px] font-semibold pointer-coarse:min-h-[44px]";

/** A changed row is drawn again where it now sorts, which can drop the keyboard. */
const keepFocus = (key: string, control: string) =>
  requestAnimationFrame(() =>
    document.querySelector<HTMLElement>(`[data-row="${CSS.escape(key)}"] ${control}`)?.focus({ preventScroll: true }),
  );

/** Date, time, "Every week" and Remove for one of the person's events. */
function EventFields({ item, event, actions }: { item: CalItem; event: CalendarEvent; actions: DayActions }) {
  const [date, setDate] = useState(event.date);
  // A move made elsewhere (Undo, the editor) shows in the field, without remounting the controls
  const [shown, setShown] = useState(event.date);
  if (shown !== event.date) {
    setShown(event.date);
    setDate(event.date);
  }
  const time = event.time ?? "All day";
  return (
    <div className="mt-2 space-y-2.5 rounded-2xl bg-[var(--dl-surface-2)] p-3">
      <div className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (date < "1900-01-01" || date === event.date) return;
            actions.onMove(item, date, event.time);
            // The Move button goes away with the move; the field takes the keyboard
            keepFocus(item.key, 'input[type="date"]');
          }}
        >
          <label className="block text-[12px] font-semibold text-[var(--dl-ink-2)]">
            Date
            <input type="date" required aria-label={`Date of ${item.title}`} value={date} onChange={(e) => setDate(e.target.value)} className={field} />
          </label>
          {date !== event.date && date >= "1900-01-01" && (
            <button type="submit" className="dl-btn dl-btn-primary mt-2 h-9 w-full cursor-pointer text-[12.5px]">
              Move
            </button>
          )}
        </form>
        <label className="block text-[12px] font-semibold text-[var(--dl-ink-2)]">
          Time
          <select
            aria-label={`Time of ${item.title}`}
            value={time}
            onChange={(e) => {
              actions.onMove(item, event.date, e.target.value === "All day" ? undefined : e.target.value);
              keepFocus(item.key, "select");
            }}
            className={`${field} cursor-pointer`}
          >
            {timeChoices(time).map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-[13px] font-medium text-[var(--dl-ink)] pointer-coarse:min-h-[44px]">
        <input
          type="checkbox"
          checked={Boolean(event.weekly)}
          onChange={(e) => actions.onWeekly(item, e.target.checked)}
          className="h-4 w-4 accent-[var(--dl-primary)]"
        />
        Every week
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={pill} onClick={() => actions.onEdit(item)}>
          Change name or length
        </button>
        <button
          type="button"
          className={`${pill} !text-[var(--dl-coral)]`}
          onClick={() => {
            dayTitle()?.focus();
            actions.onDelete(item);
          }}
        >
          Remove
        </button>
      </div>
    </div>
  );
}

function Source({ item, onOpenToday }: { item: CalItem; onOpenToday: () => void }) {
  return item.link ? (
    <button
      type="button"
      onClick={onOpenToday}
      className="inline-flex cursor-pointer items-center gap-0.5 font-medium text-[var(--dl-primary)] hover:underline"
    >
      {item.link} <ArrowUpRight className="h-3 w-3" />
    </button>
  ) : (
    <>{item.tickable ? item.meta : item.meta.split(" · ").slice(1).join(" · ")}</>
  );
}

function Row({
  item,
  open,
  onOpen,
  actions,
}: {
  item: CalItem;
  open: boolean;
  onOpen: (key: string | null) => void;
  actions: DayActions;
}) {
  const event = actions.eventOf(item);
  const titleClass = `text-[13.5px] ${
    item.done ? "text-[var(--dl-ink-3)] line-through" : "font-semibold text-[var(--dl-ink)]"
  }`;
  return (
    <li data-row={item.key} className="py-2.5">
      <div className="flex items-start gap-3">
        <span className="w-11 shrink-0 pt-0.5 text-[11.5px] font-medium tabular-nums text-[var(--dl-ink-2)]">
          {item.startMin === undefined ? "All day" : formatClock(item.startMin)}
        </span>
        <span
          aria-hidden="true"
          className="mt-0.5 h-9 w-[3px] shrink-0 rounded-full"
          style={{ background: `var(--dl-tone-${item.tone})` }}
        />
        {item.tickable && (
          <button
            type="button"
            data-on={item.done}
            aria-pressed={item.done}
            aria-label={`Toggle ${item.title}`}
            onClick={(e) => actions.onToggle(e, item)}
            className="dl-check relative after:absolute after:-inset-3"
          >
            {item.done && <Check className="h-3 w-3" strokeWidth={3} />}
          </button>
        )}
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          {event ? (
            <button
              type="button"
              aria-expanded={open}
              onClick={() => onOpen(open ? null : item.key)}
              className={`relative flex w-full cursor-pointer items-start gap-1 text-left after:absolute after:inset-x-0 after:-inset-y-3 hover:text-[var(--dl-primary)] ${titleClass}`}
            >
              <span className="min-w-0">{item.title}</span>
              <ChevronDown className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${open ? "rotate-180" : ""}`} />
            </button>
          ) : actions.deletable(item) ? (
            <button
              type="button"
              aria-label={`Edit: ${item.title}`}
              onClick={() => actions.onEdit(item)}
              className={`relative cursor-pointer text-left after:absolute after:inset-x-0 after:-inset-y-3 hover:underline ${titleClass}`}
            >
              {item.title}
            </button>
          ) : (
            <div className={titleClass}>{item.title}</div>
          )}
          <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-[var(--dl-ink-3)]">
            {item.location && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3 w-3" />
                {item.location} ·
              </span>
            )}
            <Source item={item} onOpenToday={actions.onOpenToday} />
          </div>
        </div>
        {actions.deletable(item) && (
          <DeleteButton
            small
            name={item.title}
            last={dayTitle}
            onDelete={() => actions.onDelete(item)}
            className="pointer-coarse:min-h-[44px] pointer-coarse:min-w-[44px]"
          />
        )}
      </div>
      {open && event && <EventFields item={item} event={event} actions={actions} />}
    </li>
  );
}

/** One day's events, then its things to do. */
export function DayList({
  items,
  expanded,
  onExpand,
  actions,
}: {
  items: CalItem[];
  expanded: string | null;
  onExpand: (key: string | null) => void;
  actions: DayActions;
}) {
  const todos = items.filter((i) => i.tickable);
  const groups = [
    { name: "SCHEDULE", rows: items.filter((i) => !i.tickable), note: "" },
    { name: "TO DO", rows: todos, note: `${todos.filter((t) => !t.done).length} left` },
  ];
  return (
    <div data-rows className="space-y-5">
      {groups.map(
        (g) =>
          g.rows.length > 0 && (
            <section key={g.name}>
              <div className="flex items-center justify-between">
                <h3 className="dl-eyebrow">{g.name}</h3>
                <span className="text-[11px] text-[var(--dl-ink-3)]">{g.note || g.rows.length}</span>
              </div>
              <ul className="mt-1 divide-y divide-[var(--dl-line)]">
                {g.rows.map((item) => (
                  <Row key={item.key} item={item} open={expanded === item.key} onOpen={onExpand} actions={actions} />
                ))}
              </ul>
            </section>
          )
      )}
    </div>
  );
}

function AddHere({ date, onAdd }: { date: string; onAdd: (entry: NewEntry) => void }) {
  const [kind, setKind] = useState<"event" | "task">("event");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<Category>("Me");
  const [time, setTime] = useState("All day");
  const [weekly, setWeekly] = useState(false);
  return (
    <form
      className="space-y-3 border-t border-[var(--dl-line)] pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        onAdd({
          title: title.trim(),
          category,
          kind,
          time: time === "All day" ? undefined : time,
          weekly: kind === "event" && weekly,
        });
        setTitle("");
        setWeekly(false);
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="dl-label">Add something</h3>
        <div role="group" aria-label="Kind" className="flex rounded-full bg-[var(--dl-surface-2)] p-1">
          {(["event", "task"] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
              className={`cursor-pointer rounded-full px-3 py-1 text-[12px] font-semibold capitalize pointer-coarse:min-h-[40px] ${
                kind === k ? "bg-[var(--dl-raised)] text-[var(--dl-ink)] shadow-sm" : "text-[var(--dl-ink-2)]"
              }`}
            >
              {k}
            </button>
          ))}
        </div>
      </div>
      <input
        id="cal-add-input"
        type="text"
        maxLength={120}
        autoComplete="off"
        aria-label={`New ${kind} title`}
        placeholder={`Add to ${describeDate(date).long}…`}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className="dl-input w-full pointer-coarse:min-h-[44px]"
      />
      <div className="grid grid-cols-2 gap-2.5">
        <select
          aria-label="Category"
          value={category}
          onChange={(e) => setCategory(e.target.value as Category)}
          className="dl-input cursor-pointer pointer-coarse:min-h-[44px]"
        >
          {CATEGORIES.map((c) => (
            <option key={c.key}>{c.key}</option>
          ))}
        </select>
        <select
          aria-label="Time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          className="dl-input cursor-pointer pointer-coarse:min-h-[44px]"
        >
          {timeChoices("All day").map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </div>
      {kind === "event" && (
        <label className="flex min-h-[32px] cursor-pointer items-center gap-2.5 text-[13px] font-medium text-[var(--dl-ink)] pointer-coarse:min-h-[44px]">
          <input
            type="checkbox"
            checked={weekly}
            onChange={(e) => setWeekly(e.target.checked)}
            className="h-4 w-4 accent-[var(--dl-primary)]"
          />
          Every week, for the next 26 weeks
        </label>
      )}
      <button
        type="submit"
        disabled={!title.trim()}
        className="dl-btn-primary h-11 w-full cursor-pointer rounded-full text-[13.5px] font-semibold disabled:cursor-not-allowed disabled:opacity-50"
      >
        + Add {kind}
      </button>
    </form>
  );
}

const round =
  "flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--dl-ink-2)] hover:bg-[var(--dl-surface-2)]";

export function DayDrawer({
  open,
  date,
  today,
  items,
  hidden,
  expanded,
  focusAdd,
  onDate,
  onExpand,
  onAdd,
  onClose,
  actions,
  undo,
}: {
  open: boolean;
  date: string;
  today: string;
  items: CalItem[];
  /** The categories switched off on the page. */
  hidden: string[];
  expanded: string | null;
  focusAdd: boolean;
  onDate: (date: string) => void;
  onExpand: (key: string | null) => void;
  onAdd: (entry: NewEntry) => void;
  onClose: () => void;
  actions: DayActions;
  /** The pop-up's Undo, which the drawer's Tab cycle cannot reach. */
  undo?: { title: string; run: () => void };
}) {
  const day = describeDate(date);
  const hours = items.reduce((sum, i) => sum + i.durationMin, 0) / 60;
  return (
    <DrawerShell open={open} label={day.long} width={460} onClose={onClose}>
      <div
        // The drawer takes the focus when it opens; "Add an event" sends it on to the field
        ref={(node) => {
          if (node && focusAdd && !node.dataset.sent) {
            node.dataset.sent = "1";
            requestAnimationFrame(() => node.querySelector<HTMLElement>("#cal-add-input")?.focus());
          }
        }}
        className="space-y-5 bg-[var(--dl-surface)] p-5 sm:p-6 min-h-full"
      >
        <header className="flex items-start gap-1">
          <div className="min-w-0 flex-1">
            <h2 id="cal-day" tabIndex={-1} className="dl-font-display text-[30px] leading-tight text-[var(--dl-ink)] outline-none">
              {date === today ? "Today" : day.weekday}
            </h2>
            <p aria-live="polite" className="text-[12.5px] text-[var(--dl-ink-2)]">
              {day.dayMonth} · {items.length} {items.length === 1 ? "thing" : "things"} ·{" "}
              {hours.toFixed(1).replace(/\.0$/, "")}h booked
              {hidden.length > 0 && ` · hidden: ${hidden.join(", ")}`}
            </p>
          </div>
          <button type="button" aria-label="Previous day" onClick={() => onDate(addDays(date, -1))} className={round}>
            <ChevronLeft className="h-[18px] w-[18px]" />
          </button>
          <button type="button" aria-label="Next day" onClick={() => onDate(addDays(date, 1))} className={round}>
            <ChevronRight className="h-[18px] w-[18px]" />
          </button>
          <button type="button" aria-label="Close" onClick={onClose} className={round}>
            <X className="h-[18px] w-[18px]" />
          </button>
        </header>

        {/* Seen only when tabbed to: the pop-up beside the drawer serves the mouse and touch */}
        {undo && (
          <button
            type="button"
            onClick={() => {
              dayTitle()?.focus();
              undo.run();
            }}
            className={`${pill} sr-only !m-0 focus:not-sr-only focus:!block focus:w-full`}
          >
            Undo: {undo.title}
          </button>
        )}

        {items.length === 0 && (
          <p className="rounded-2xl border border-dashed border-[var(--dl-line)] p-5 text-center text-[13px] text-[var(--dl-ink-3)]">
            {hidden.length
              ? `Nothing to show on ${day.long}. Hidden: ${hidden.join(", ")}.`
              : `Nothing scheduled yet for ${day.long}. Add an event or task to fill it.`}
          </p>
        )}
        <DayList items={items} expanded={expanded} onExpand={onExpand} actions={actions} />
        <AddHere date={date} onAdd={onAdd} />
        {date === today && (
          <button type="button" onClick={actions.onOpenToday} className={`${pill} h-11 w-full`}>
            Open your day
          </button>
        )}
      </div>
    </DrawerShell>
  );
}
