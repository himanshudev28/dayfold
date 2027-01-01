"use client";

import React from "react";
import { CalendarClock, CalendarRange, GripHorizontal, Plus } from "lucide-react";
import { DAY_END_MIN, DAY_START_MIN, coveredMinutes, formatDuration, getDayStatus, todaysEvents } from "@/lib/schedule";
import { formatTimeHHMM, usePlanner } from "@/lib/store";
import { useNow } from "@/lib/useNow";
import { BusyHours } from "./BusyHours";
import { DayTimeline } from "./DayTimeline";

/** "Your day": the timeline, the busy hours and the four totals. */
export function YourDay() {
  const { state, todayKey, setActiveView, moveBlock, setSelectedBlockId, setQuickAddOpen, setEditing } = usePlanner();

  const now = useNow(60 * 1000);
  const liveNowMin = now.getHours() * 60 + now.getMinutes();
  const events = todaysEvents(state.calendarEvents, todayKey);
  const plan = [...state.blocks, ...events];
  const day = getDayStatus(plan, liveNowMin);
  // For the example in an empty day: an hour that is over would be read as tomorrow
  const nextHour = Math.min(23, now.getHours() + 1);
  const plannedMin = plan.reduce((sum, b) => sum + b.durationMin, 0);
  const freeMin = DAY_END_MIN - DAY_START_MIN - coveredMinutes(plan, DAY_START_MIN, DAY_END_MIN);
  return (
    <section id="today-timeline" className="dl-card p-5 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="dl-wiggle flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-[var(--dl-primary-soft)] text-[var(--dl-primary)]">
            <CalendarRange className="h-[18px] w-[18px]" />
          </span>
          <div>
            <h2 className="dl-font-display text-[22px] leading-[1.1] tracking-[-0.015em] text-[var(--dl-ink)]">Your day</h2>
            <p className="mt-0.5 text-[13px] text-[var(--dl-ink-2)]">
              {state.blocks.length} {state.blocks.length === 1 ? "block" : "blocks"} ·{" "}
              {events.length > 0 && `${events.length} ${events.length === 1 ? "event" : "events"} · `}
              {formatDuration(plannedMin)} planned ·{" "}
              {day.current ? (
                <>
                  now:{" "}
                  <strong className="font-semibold text-[var(--dl-ink)]">{day.current.title}</strong>
                </>
              ) : day.next ? (
                <>
                  next:{" "}
                  <strong className="font-semibold text-[var(--dl-ink)]">{day.next.title}</strong>{" "}
                  in {formatDuration(day.next.startMin - liveNowMin)}
                </>
              ) : (
                "nothing left today"
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {state.blocks.length > 0 && (
            <div className="dl-chip dl-chip-grey">
              <GripHorizontal className="h-3 w-3" />
              <span className="pointer-coarse:hidden">Drag to move · tap to open</span>
              <span className="hidden pointer-coarse:inline">Hold to move · tap to open</span>
            </div>
          )}
          <button
            type="button"
            onClick={() => setQuickAddOpen(true)}
            className="dl-btn dl-btn-ghost h-7 gap-1 px-3 text-[12px] font-semibold"
          >
            <Plus className="h-3 w-3" />
            Add to today
          </button>
          <button
            type="button"
            onClick={() => setEditing({ kind: "block" })}
            className="dl-btn dl-btn-ghost h-7 gap-1 px-3 text-[12px] font-semibold"
          >
            <CalendarClock className="h-3 w-3" />
            Add a time block
          </button>
        </div>
      </div>

      {plan.length === 0 && (
        <p className="mt-4 rounded-2xl border border-dashed border-[var(--dl-line)] bg-[var(--dl-surface-2)]/50 p-4 text-center text-[13px] text-[var(--dl-ink-3)]">
          Nothing planned yet. Add something with a time, such as &ldquo;Deep work at {nextHour % 12 || 12}
          {nextHour < 12 ? "am" : "pm"}&rdquo;.
        </p>
      )}

      <DayTimeline
        blocks={state.blocks}
        events={events}
        nowMin={liveNowMin}
        nowLabel={formatTimeHHMM(now)}
        currentId={day.current?.id}
        onMove={moveBlock}
        onOpen={setSelectedBlockId}
        onOpenEvent={() => setActiveView("calendar")}
      />

      <BusyHours blocks={plan} nowMin={liveNowMin} />

      {/* Bottom 4 summary cards */}
      <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[
          { label: "Planned", value: formatDuration(plannedMin), tone: "blue" },
          { label: "Free time", value: formatDuration(freeMin), tone: "green" },
          { label: "Done so far", value: formatDuration(day.doneMin), tone: "violet" },
          {
            label: "Left today",
            value: `${day.ahead.length} ${events.length > 0 ? "thing" : "block"}${day.ahead.length === 1 ? "" : "s"}`,
            tone: "coral",
          },
        ].map((s) => (
          <div
            key={s.label}
            className="rounded-2xl p-3"
            style={{ background: `var(--dl-soft-${s.tone})` }}
          >
            <div className="text-[11.5px] font-semibold" style={{ color: `var(--dl-tone-${s.tone})` }}>
              {s.label}
            </div>
            <div className="dl-font-display text-[24px] leading-none text-[var(--dl-ink)] mt-0.5">
              {s.value}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
