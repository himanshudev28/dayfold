"use client";

import React, { useRef, useState } from "react";
import { Trash2, X } from "lucide-react";
import { addDays, fromKey, isDateKey } from "@/lib/dates";
import {
  billLook, CATEGORY_TONE, eventLength, freeStart, itemExists, longestMonth, type Editing, type ItemEdit, type ItemKind,
} from "@/lib/items";
import { CURRENCY, parseAmount } from "@/lib/money";
import { canDeleteEvent } from "@/lib/remove";
import { DAY_END_MIN, DAY_START_MIN, formatClock, formatDuration, todaysEvents } from "@/lib/schedule";
import { usePlanner } from "@/lib/store";
import type { PlannerState, ToneKey } from "@/lib/types";
import { DrawerShell, toneGradient } from "./Drawers";

const NAME: Record<ItemKind, string> = {
  bill: "bill", jar: "savings jar", birthday: "birthday", block: "time block", task: "task", event: "event",
};
const NAME_HINT: Record<ItemKind, string> = {
  bill: "Rent, phone, gym…", jar: "New bike, holiday…", birthday: "Whose birthday?", block: "Deep work, gym, lunch…",
  task: "What needs doing?", event: "What is it?",
};
const NEW_TONE: Record<ItemKind, ToneKey> = {
  bill: "coral", jar: "sky", birthday: "pink", block: "blue", task: "violet", event: "blue",
};
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const CATEGORIES = Object.keys(CATEGORY_TONE) as (keyof typeof CATEGORY_TONE)[];
const TASK_CATEGORIES = ["Work", "Life", "Home", "Health", "Money"];
const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240];
const TASK_LENGTHS = ["5m", "10m", "15m", "30m", "45m", "1h", "1h 30m", "2h"];

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
/** The usual choices, and the one that is set when it is another. */
const withOwn = <T,>(list: T[], own: T) => (list.includes(own) ? list : [own, ...list]);
const amountText = (n: number) => (n ? String(Math.round(n * 100) / 100) : "");
/** The days the planner can store. */
const isRealDay = (day: string) => isDateKey(day) && day >= "2020-01-01" && day <= "2099-12-31";

/** What the fields start with. Every field is text, as inputs give it. */
function start(state: PlannerState, { kind, id }: Editing, nowMin: number): Record<string, string> {
  const today = state.currentDate;
  if (kind === "bill") {
    const b = state.bills.find((x) => x.id === id);
    return b
      ? { name: b.name, amount: amountText(b.amount), dueDay: String(b.dueDay), sub: billLook(b).sub ? "yes" : "" }
      : { name: "", amount: "", dueDay: String(fromKey(today).getDate()), sub: "" };
  }
  if (kind === "jar") {
    const j = state.savingsJars.find((x) => x.id === id);
    return { name: j?.name ?? "", target: amountText(j?.target ?? 0), saved: amountText(j?.saved ?? 0), monthly: amountText(j?.monthly ?? 0) };
  }
  if (kind === "birthday") {
    const b = state.birthdays.find((x) => x.id === id);
    const [year, month, day] = addDays(today, b?.daysLeft ?? 0).split("-").map(Number);
    return {
      name: b?.name ?? "", month: b?.leapDay ? "2" : String(month), day: b?.leapDay ? "29" : String(day),
      born: b && !b.ageUnknown ? String(year - b.turns) : "", gifts: b?.gifts.map((g) => g.text).join("\n") ?? "",
    };
  }
  if (kind === "task") {
    const t = [...state.tasks, ...state.laterTasks].find((x) => x.id === id);
    return {
      name: t?.title ?? "", category: t?.category ?? "Work", duration: t?.duration ?? "15m",
      date: t?.date && t.date > today ? t.date : today, note: t?.note ?? "", done: t?.done ? "yes" : "",
    };
  }
  if (kind === "event") {
    const e = state.calendarEvents.find((x) => x.id === id);
    const { title, durationMin } = e ? eventLength(e) : { title: "", durationMin: 60 };
    return { name: title, category: e?.category ?? "Me", date: e?.date ?? today, time: e?.time ?? "", durationMin: String(durationMin) };
  }
  const at = freeStart([...state.blocks, ...todaysEvents(state.calendarEvents, today)], nowMin);
  return { name: "", category: "Work", time: formatClock(at), durationMin: "60", place: "" };
}

/** The fields as one edit, or what is wrong with them. */
function read({ kind, id }: Editing, f: Record<string, string>, today: string): ItemEdit | string {
  const name = f.name.trim();
  if (!name) return "Give it a name first.";
  /** An empty amount is 0; one that cannot be read is null. */
  const amount = (text: string) => (/^[₹\s]*(0+(\.0*)?)?\s*$/.test(text) ? 0 : parseAmount(text) || null);
  if (kind === "bill") {
    const value = amount(f.amount);
    if (!value) return `Write the amount as a number, such as ${CURRENCY}499.`;
    return { kind, id, values: { name, amount: value, dueDay: Number(f.dueDay), sub: f.sub === "yes" } };
  }
  if (kind === "jar") {
    const [target, saved, monthly] = [amount(f.target), amount(f.saved), amount(f.monthly)];
    if (!target) return `Write the goal as a number, such as ${CURRENCY}20,000.`;
    if (saved === null || monthly === null) return "Write amounts as numbers, or leave them empty.";
    if (saved > target) return "Saved so far is more than the goal.";
    return { kind, id, values: { name, target, saved, monthly } };
  }
  if (kind === "birthday") {
    const [month, day] = [Number(f.month), Number(f.day)];
    const born = f.born.trim() ? Number(f.born) : null;
    if (day > longestMonth(month)) return `${MONTHS[month - 1]} has only ${longestMonth(month)} days.`;
    const thisYear = Number(today.slice(0, 4));
    if (born !== null && !(Number.isInteger(born) && born >= 1900 && born <= thisYear)) {
      return `Write the year in full, between 1900 and ${thisYear}, or leave it empty.`;
    }
    const gifts = f.gifts.split("\n").map((g) => g.trim()).filter(Boolean);
    return { kind, id, values: { name, month, day, born, gifts } };
  }
  if (kind === "task") {
    if (!isRealDay(f.date) || f.date < today) return "Pick today or a later day.";
    return { kind, id, values: { title: name, category: f.category, duration: f.duration, date: f.date, note: f.note.trim() } };
  }
  const category = f.category as (typeof CATEGORIES)[number];
  if (kind === "event") {
    if (!isRealDay(f.date)) return "Pick a day, with the year in full.";
    return { kind, id, values: { title: name, date: f.date, time: f.time, durationMin: Number(f.durationMin), category } };
  }
  if (!f.time) return "Pick a start time.";
  const startMin = minutesOf(f.time);
  if (startMin < DAY_START_MIN || startMin > DAY_END_MIN) {
    return `Your day runs from ${formatClock(DAY_START_MIN)} to ${formatClock(DAY_END_MIN)}. For other times, add it in the Calendar.`;
  }
  return { kind, values: { title: name, startMin, durationMin: Number(f.durationMin), place: f.place.trim(), category } };
}

/** One form for adding or changing a bill, a jar, a birthday, a task or an event, and for adding a time block. */
export function ItemEditor() {
  const { editing, setEditing } = usePlanner();
  const close = () => setEditing(null);
  return (
    <DrawerShell
      open={editing !== null}
      label={editing ? `${editing.id ? "Edit" : "New"} ${NAME[editing.kind]}` : ""}
      width={440}
      onClose={close}
    >
      {editing && <Form key={`${editing.kind}-${editing.id ?? "new"}`} editing={editing} onClose={close} />}
    </DrawerShell>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="dl-eyebrow">{label}</span>
      <span className="mt-1.5 block">{children}</span>
      {hint && <span className="mt-1 block text-[12px] text-[var(--dl-ink-3)]">{hint}</span>}
    </label>
  );
}

function Form({ editing, onClose }: { editing: Editing; onClose: () => void }) {
  const { state, saveItem, deleteOwn, deleteTask, deleteCalendarEvent, todayKey } = usePlanner();
  const { kind, id } = editing;
  const [first] = useState(() => {
    const now = new Date();
    return start(state, editing, now.getHours() * 60 + now.getMinutes());
  });
  const [fields, setFields] = useState(first);
  /** The form stays on screen while it slides away: a second click must not add a second one. */
  const sent = useRef(false);
  const [problem, setProblem] = useState("");
  const event = kind === "event" ? state.calendarEvents.find((e) => e.id === id) : undefined;
  const isTask = event?.kind === "task";

  /** `value` and `onChange` of the field with this name. */
  const bind = (key: string) => ({
    value: fields[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
      const { value } = e.target;
      setFields((f) => ({ ...f, [key]: value }));
      setProblem("");
    },
  });
  const money = (key: string, hint = `${CURRENCY}0`) => (
    <input className="dl-input" inputMode="decimal" maxLength={14} autoComplete="off" placeholder={hint} {...bind(key)} />
  );
  const lengths = (
    <Field label="Length">
      <select className="dl-input cursor-pointer" {...bind("durationMin")}>
        {withOwn(LENGTHS, Number(fields.durationMin)).map((m) => (
          <option key={m} value={m}>{formatDuration(m)}</option>
        ))}
      </select>
    </Field>
  );
  const categories = (list: string[]) => (
    <Field label="Category">
      <select className="dl-input cursor-pointer" {...bind("category")}>
        {list.map((c) => <option key={c}>{c}</option>)}
      </select>
    </Field>
  );

  const remove = () => {
    onClose();
    if (kind === "task") deleteTask(id!);
    else if (kind === "event") deleteCalendarEvent(id!);
    else if (kind !== "block") deleteOwn(kind, id!);
  };
  const what = isTask ? "task" : NAME[kind];

  return (
    <form
      noValidate
      className="flex min-h-full flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        if (sent.current) return;
        // Fields left alone take what is there now: another tab or device may have changed it meanwhile
        const now = id && itemExists(state, editing) ? start(state, editing, 0) : first;
        const latest = Object.fromEntries(
          Object.entries(fields).map(([key, value]) => [key, value === first[key] ? (now[key] ?? value) : value]),
        );
        const edit = read(editing, latest, todayKey);
        if (typeof edit === "string") return setProblem(edit);
        sent.current = true;
        saveItem(edit);
      }}
    >
      <div className="relative shrink-0 overflow-hidden px-6 pt-6 pb-5 text-white" style={{ background: toneGradient(NEW_TONE[kind]) }}>
        <span className="pointer-events-none absolute -top-10 -right-10 h-36 w-36 rounded-full bg-white/15" />
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="absolute top-4 right-4 z-10 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-black/20 transition-colors hover:bg-black/30"
        >
          <X className="h-4 w-4" />
        </button>
        <h2 className="dl-display pr-10 text-[30px] leading-tight text-white">{id ? "Edit" : "New"} {what}</h2>
      </div>

      <div className="flex flex-1 flex-col gap-5 p-6">
        <Field label={kind === "task" || kind === "event" || kind === "block" ? "Title" : "Name"}>
          <input data-autofocus className="dl-input" maxLength={120} autoComplete="off" placeholder={NAME_HINT[kind]} {...bind("name")} />
        </Field>

        {kind === "bill" && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Amount a month">{money("amount")}</Field>
              <Field label="Day it is due">
                <select className="dl-input cursor-pointer" {...bind("dueDay")}>
                  {Array.from({ length: 31 }, (_, i) => <option key={i}>{i + 1}</option>)}
                </select>
              </Field>
            </div>
            <label className="flex cursor-pointer items-center gap-3 text-[14px]">
              <input
                type="checkbox"
                className="h-[18px] w-[18px] accent-[var(--dl-primary)]"
                checked={fields.sub === "yes"}
                onChange={(e) => { const sub = e.target.checked ? "yes" : ""; setFields((f) => ({ ...f, sub })); }}
              />
              This is a subscription
            </label>
          </>
        )}

        {kind === "jar" && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Goal">{money("target")}</Field>
              <Field label="Saved so far">{money("saved")}</Field>
            </div>
            <Field label="Each month" hint="Optional. Shows when the jar will be full.">{money("monthly")}</Field>
          </>
        )}

        {kind === "birthday" && (
          <>
            <div className="grid grid-cols-[72px_minmax(0,1fr)_92px] gap-3">
              <Field label="Day">
                <select className="dl-input cursor-pointer" {...bind("day")}>
                  {Array.from({ length: 31 }, (_, i) => <option key={i}>{i + 1}</option>)}
                </select>
              </Field>
              <Field label="Month">
                <select className="dl-input cursor-pointer" {...bind("month")}>
                  {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                </select>
              </Field>
              <Field label="Year born">
                <input className="dl-input" inputMode="numeric" maxLength={4} autoComplete="off" placeholder="Optional" {...bind("born")} />
              </Field>
            </div>
            <Field label="Gift ideas" hint="One on each line.">
              <textarea className="dl-input min-h-[92px]" {...bind("gifts")} />
            </Field>
          </>
        )}

        {kind === "block" && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Starts"><input type="time" className="dl-input" {...bind("time")} /></Field>
              {lengths}
            </div>
            {categories(CATEGORIES)}
            <Field label="Where"><input className="dl-input" maxLength={200} placeholder="Optional: a place or a link" {...bind("place")} /></Field>
          </>
        )}

        {kind === "task" && (
          <>
            <div className="grid grid-cols-2 gap-3">
              {categories(withOwn(TASK_CATEGORIES, fields.category))}
              <Field label="Length">
                <select className="dl-input cursor-pointer" {...bind("duration")}>
                  {withOwn(TASK_LENGTHS, fields.duration).map((d) => <option key={d}>{d}</option>)}
                </select>
              </Field>
            </div>
            {!fields.done && (
              <Field label="Day" hint="A later day takes it off today's list until then.">
                <input type="date" className="dl-input" min={todayKey} {...bind("date")} />
              </Field>
            )}
            <Field label="Note"><textarea className="dl-input min-h-[92px]" maxLength={2000} placeholder="Optional" {...bind("note")} /></Field>
          </>
        )}

        {kind === "event" && (
          <>
            <Field label="Day"><input type="date" className="dl-input" {...bind("date")} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Time" hint="Empty means all day."><input type="time" className="dl-input" {...bind("time")} /></Field>
              {fields.time && lengths}
            </div>
            {categories(CATEGORIES)}
          </>
        )}

        <div className="mt-auto pt-2">
          {/* Always there, so that a screen reader hears it when it fills */}
          <p role="alert" className="mb-2 min-h-[20px] text-[13px] font-medium text-[var(--dl-coral)]">{problem}</p>
          <div className="flex gap-2">
            <button type="submit" className="dl-btn dl-btn-primary flex-1">{id ? "Save" : `Add ${what}`}</button>
            {id && itemExists(state, editing) && (!event || canDeleteEvent(event)) && (
              <button
                type="button"
                aria-label={`Delete ${what}`}
                title="Delete"
                onClick={remove}
                className="dl-btn dl-btn-ghost w-[44px] !px-0 hover:!text-[var(--dl-coral)]"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </form>
  );
}
