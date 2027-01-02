"use client";

import React, { useState } from "react";
import { Check, ChevronLeft, ChevronRight, X } from "lucide-react";
import { DrawerShell } from "@/components/shared/Drawers";
import { addDays, formatDayMonth, formatWeekday, type DateKey } from "@/lib/dates";
import { daySheet, latestRecordKey, type DaySheet } from "@/lib/daySheet";
import { formatMoney } from "@/lib/money";
import { extrasOf } from "@/lib/planner-docs";
import { formatDuration } from "@/lib/schedule";
import { usePlanner } from "@/lib/store";
import { focusByTaskOn } from "@/lib/today/focus";

const MOODS = ["Rough", "Low", "Okay", "Good", "Great"];
const clock = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const STEP =
  "flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--dl-surface-2)] text-[var(--dl-ink)] aria-disabled:cursor-default aria-disabled:opacity-40";

const Part = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section>
    <h3 className="dl-eyebrow">{title}</h3>
    <div className="mt-1.5 text-[13.5px] leading-[20px] text-[var(--dl-ink)]">{children}</div>
  </section>
);

const Tick = ({ done, children }: { done: boolean; children: React.ReactNode }) => (
  <li className="flex items-start gap-2 py-0.5">
    <span aria-hidden="true" className="flex h-5 w-4 shrink-0 items-center justify-center">
      {done ? <Check className="h-3.5 w-3.5 text-[var(--dl-mint)]" strokeWidth={3} /> : <span className="h-1.5 w-1.5 rounded-full bg-[var(--dl-line-2)]" />}
    </span>
    <span className="min-w-0 break-words">{children}</span>
    <span className="sr-only">{done ? ", done" : ", not done"}</span>
  </li>
);

function Sheet({ sheet }: { sheet: DaySheet }) {
  const { state } = usePlanner();
  const byTask = focusByTaskOn(state, sheet.date);
  const pages = extrasOf(state).pagesRead[sheet.date];
  return (
    <div className="space-y-5">
      <Part title="MOOD">{sheet.mood === null ? "Not noted" : MOODS[sheet.mood]}</Part>
      <Part title="FOCUS">
        {sheet.focusMinutes ? `${formatDuration(sheet.focusMinutes)} in ${sheet.focusSessions} ${sheet.focusSessions === 1 ? "session" : "sessions"}` : "None"}
        {byTask.length > 0 && (
          <ul className="text-[var(--dl-ink-2)]">
            {byTask.map((t) => (
              <li key={t.id}>{t.title} · {formatDuration(t.minutes)}</li>
            ))}
          </ul>
        )}
      </Part>
      <Part title="TASKS">
        {sheet.tasksDone.length + sheet.tasksNotDone.length === 0 ? (
          "None kept"
        ) : (
          <ul>
            {sheet.tasksDone.map((t) => <Tick key={t.id} done>{t.title}</Tick>)}
            {sheet.tasksNotDone.map((t) => <Tick key={t.id} done={false}>{t.title}</Tick>)}
          </ul>
        )}
      </Part>
      <Part title="PLAN">
        {sheet.blocks.length === 0 ? (
          "Nothing was planned"
        ) : (
          <ul>
            {sheet.blocks.map((b) => (
              <Tick key={b.id} done={Boolean(b.done)}>
                <span className="tabular-nums text-[var(--dl-ink-3)]">{clock(b.startMin)}</span> {b.title}
              </Tick>
            ))}
          </ul>
        )}
      </Part>
      {sheet.habits.length > 0 && (
        <Part title="HABITS">
          <ul>
            {sheet.habits.map((h) => <Tick key={h.id} done={h.done}>{h.name}</Tick>)}
          </ul>
        </Part>
      )}
      <div className="grid grid-cols-2 gap-4">
        <Part title="WATER">{sheet.water.glasses} of {sheet.water.goal} glasses</Part>
        <Part title="STEPS">{sheet.steps.count.toLocaleString("en-IN")} of {sheet.steps.goal.toLocaleString("en-IN")}</Part>
        <Part title="SPENT">{formatMoney(sheet.spending.total)}</Part>
        {pages ? <Part title="PAGES">{pages} read</Part> : null}
      </div>
    </div>
  );
}

/** The link under Today's list, and the read-only sheet it opens. Nothing here changes the planner. */
export function LookBack() {
  const { state, todayKey } = usePlanner();
  const [date, setDate] = useState<DateKey | null>(null);
  const latest = latestRecordKey(state);
  if (!latest) return null;
  const sheet = date ? daySheet(state, date) : null;
  const label = latest === addDays(todayKey, -1) ? "Look back at yesterday" : `Look back at ${formatDayMonth(latest)}`;
  const title = sheet ? `${formatWeekday(sheet.date)}, ${formatDayMonth(sheet.date)}` : "";
  return (
    <>
      <button
        type="button"
        onClick={() => setDate(latest)}
        aria-haspopup="dialog"
        className="mt-2 flex min-h-11 w-full cursor-pointer items-center justify-center rounded-xl text-[14px] font-semibold text-[var(--dl-primary)] transition-colors hover:bg-[var(--dl-surface-2)]"
      >
        {label}
      </button>
      <DrawerShell open={Boolean(sheet)} label={`Look back: ${title}`} width={440} onClose={() => setDate(null)}>
        {sheet && (
          <div className="p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <button type="button" aria-label="Earlier day" aria-disabled={!sheet.previous} onClick={() => sheet.previous && setDate(sheet.previous)} className={STEP}>
                <ChevronLeft className="h-4 w-4" />
              </button>
              <h2 aria-live="polite" className="dl-display min-w-0 flex-1 text-center text-[22px] leading-tight text-[var(--dl-ink)]">
                {title}
              </h2>
              <button type="button" aria-label="Later day" aria-disabled={!sheet.next} onClick={() => sheet.next && setDate(sheet.next)} className={STEP}>
                <ChevronRight className="h-4 w-4" />
              </button>
              <button type="button" data-autofocus aria-label="Close" onClick={() => setDate(null)} className={STEP}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-5">
              <Sheet sheet={sheet} />
            </div>
          </div>
        )}
      </DrawerShell>
    </>
  );
}
