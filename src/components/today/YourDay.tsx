"use client";

import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { CalendarClock, Plus } from "lucide-react";
import { EmptyLine } from "@/components/shared/EmptyLine";
import { toKey } from "@/lib/dates";
import { freeStarts, moveBlockTo, moveToTomorrow, undoMove, undoTomorrow } from "@/lib/plan/actions";
import { applyLate, undoLate, type Move } from "@/lib/plan/late";
import { dayBlocks, removeBlock, restoreBlock } from "@/lib/plan/link";
import { applyPlan, busyToday, planDay, toPlan, undoPlan } from "@/lib/plan/planDay";
import { prefsOf } from "@/lib/planner-docs";
import { formatDuration, getDayStatus, todaysEvents } from "@/lib/schedule";
import { formatTimeHHMM, usePlanner } from "@/lib/store";
import { pageShown } from "@/lib/look";
import type { TaskItem } from "@/lib/types";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { useNow } from "@/lib/useNow";
import { DayBands } from "./DayBands";
import { PlanBar, ResultLine, type PlanResult } from "./PlanBar";
import { RunningLate } from "./RunningLate";
import { flyChips, shootChips, type ChipShot } from "./flight";
import "./yourDay.css";

const unchanging = () => () => {};

/** "Your day": the heading, Plan my day, Running late and the three bands. */
export function YourDay() {
  const { state, owner, todayKey, setActiveView, setSelectedBlockId, setQuickAddOpen, editing, setEditing, change, showToast } =
    usePlanner();

  const now = useNow(60 * 1000);
  const liveNowMin = now.getHours() * 60 + now.getMinutes();
  const blocks = dayBlocks(state);
  const events = todaysEvents(state.calendarEvents, todayKey);
  const plan = [...blocks, ...events];
  const tasks = toPlan(state);
  const day = getDayStatus(plan, liveNowMin);
  // For the example in an empty day: an hour that is over would be read as tomorrow
  const nextHour = Math.min(23, now.getHours() + 1);
  const plannedMin = plan.reduce((sum, b) => sum + b.durationMin, 0);

  const phone = useMediaQuery("(max-width: 767px)");
  // The built page knows neither the width nor the hour: the rows wait, unseen, rather than jump
  const ready = useSyncExternalStore(unchanging, () => true, () => false);

  // A result or an open panel is about one planner on one day
  const key = `${owner}|${state.currentDate}`;
  const [stored, setResult] = useState<PlanResult | null>(null);
  const result = stored?.key === key ? stored : null;
  const [lateFor, setLateFor] = useState<string | null>(null);
  const lateOpen = lateFor === key;

  const sectionRef = useRef<HTMLElement>(null);
  const planRef = useRef<HTMLButtonElement>(null);
  const lateRef = useRef<HTMLButtonElement>(null);

  const flight = useRef<{ shots: ChipShot[]; ids: Map<string, string> } | null>(null);
  const stopFlight = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    const next = flight.current;
    if (!next || !sectionRef.current) return;
    flight.current = null;
    stopFlight.current = flyChips(sectionRef.current, next.shots, next.ids);
  }, [state.blocks]);
  useEffect(() => () => stopFlight.current(), []);

  /** The real day has moved on since this page drew its times: do nothing. */
  const stale = () => toKey(new Date()) !== state.currentDate;

  const planMyDay = () => {
    if (stale()) return;
    stopFlight.current();
    const { dayFrom, dayTo } = prefsOf(state);
    const { placed, noRoom } = planDay({
      tasks,
      busy: busyToday(state),
      nowMin: liveNowMin,
      window: { from: dayFrom, to: dayTo },
    });
    const { undo } = applyPlan(state, placed);
    const shots = placed.length ? shootChips(sectionRef.current) : null;
    if (shots) {
      flight.current = { shots, ids: new Map(tasks.flatMap((t) => placed.filter((b) => b.id === `plan-${t.id}`).map((b) => [t.id, b.id]))) };
    }
    if (placed.length) change((s) => applyPlan(s, placed).state);
    const done = placed.length ? `${placed.length} planned.` : "";
    const left = noRoom.length ? `No room for ${noRoom.length}.` : "";
    setResult({
      key,
      text: !tasks.length
        ? "Nothing to plan: add a task first."
        : !placed.length
          ? "No room left today."
          : [done, left].filter(Boolean).join(" "),
      done,
      noRoom: noRoom.map((t) => t.id),
      undo: placed.length
        ? () => {
            stopFlight.current();
            change((s) => undoPlan(s, undo));
          }
        : undefined,
    });
  };

  // A task left over may since have been placed by hand: that one stays on today
  const leftOver = result?.noRoom?.filter((id) => tasks.some((t) => t.id === id)) ?? [];

  const tomorrow = (ids: string[]) => {
    const { undo } = moveToTomorrow(state, ids);
    change((s) => moveToTomorrow(s, ids).state);
    const undoPlanned = result?.undo;
    setResult({
      key,
      text: [result?.done, `${undo.tasks.length} moved to tomorrow.`].filter(Boolean).join(" "),
      // One Undo takes back the move and the plan it followed
      undo: () => {
        change((s) => undoTomorrow(s, undo));
        undoPlanned?.();
      },
    });
    planRef.current?.focus({ preventScroll: true });
  };

  const closeLate = () => {
    setLateFor(null);
    lateRef.current?.focus({ preventScroll: true });
  };
  const applyRunningLate = (moves: Move[], by: number) => {
    closeLate();
    if (stale()) return;
    const { undo } = applyLate(state, moves);
    change((s) => applyLate(s, moves).state);
    setResult({
      key,
      text: `${undo.moves.length} moved ${by}m later.`,
      undo: () => change((s) => undoLate(s, undo)),
    });
  };

  const moveTo = (id: string, startMin: number, toast: boolean) => {
    const moved = moveBlockTo(state, id, startMin);
    if (!moved) return false;
    change((s) => moveBlockTo(s, id, startMin)?.state ?? null);
    if (toast) {
      showToast({
        title: "Block moved",
        subtitle: blocks.find((b) => b.id === id)?.title ?? "",
        tone: "blue",
        icon: "check",
        action: { label: "Undo", run: () => change((s) => undoMove(s, moved.undo)) },
      });
    }
    return true;
  };

  const place = (task: TaskItem, startMin: number) => {
    if (stale()) return false;
    const { placed } = planDay({
      tasks: [task],
      busy: [],
      nowMin: startMin,
      window: { from: startMin, to: 24 * 60 },
    });
    if (!placed.length) return false;
    const { undo } = applyPlan(state, placed);
    change((s) => applyPlan(s, placed).state);
    showToast({
      title: "Planned",
      subtitle: task.title,
      tone: "blue",
      icon: "check",
      action: { label: "Undo", run: () => change((s) => undoPlan(s, undo)) },
    });
    return true;
  };

  const remove = (id: string) => {
    const gone = removeBlock(state, id);
    if (!gone) return;
    change((s) => removeBlock(s, id)?.state ?? null);
    showToast({
      title: "Block removed",
      subtitle: blocks.find((b) => b.id === id)?.title ?? "",
      tone: "coral",
      icon: "check",
      action: { label: "Undo", run: () => change((s) => restoreBlock(s, gone.removed)) },
    });
    planRef.current?.focus({ preventScroll: true });
  };

  // Saving the first block removes the empty line's button, the one the drawer would return to
  const headerAddRef = useRef<HTMLButtonElement>(null);
  const addedFromEmpty = useRef(false);
  useEffect(() => {
    if (editing || !addedFromEmpty.current) return;
    addedFromEmpty.current = false;
    headerAddRef.current?.focus({ preventScroll: true });
  }, [editing]);

  // Moves from a pointer get a toast with Undo; an arrow key is undone by the other arrow
  const pointerDown = useRef(false);

  return (
    <section
      ref={sectionRef}
      id="today-timeline"
      className="dl-card p-5 md:p-6"
      onPointerDownCapture={() => (pointerDown.current = true)}
      onKeyDownCapture={() => (pointerDown.current = false)}
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="dl-font-display text-[30px] leading-[1.05] tracking-[-0.015em] text-[var(--dl-ink)] md:text-[38px]">
            Your day
          </h2>
          <p className="mt-2 text-[14.5px] text-[var(--dl-ink-2)]">
            {formatDuration(plannedMin)} planned,{" "}
            {day.current ? (
              <>
                now <strong className="font-semibold text-[var(--dl-ink)]">{day.current.title}</strong>
              </>
            ) : day.next ? (
              <>
                next <strong className="font-semibold text-[var(--dl-ink)]">{day.next.title}</strong> in{" "}
                {formatDuration(day.next.startMin - liveNowMin)}
              </>
            ) : (
              "nothing left today"
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PlanBar
            onPlan={planMyDay}
            lateOpen={lateOpen}
            onLate={() => setLateFor(lateOpen || stale() ? null : key)}
            planRef={planRef}
            lateRef={lateRef}
          />
          <button type="button" onClick={() => setQuickAddOpen(true)} className="dl-btn dl-btn-ghost dl-headbtn">
            <Plus aria-hidden="true" className="h-3.5 w-3.5" />
            Add to today
          </button>
          {/* An empty day offers it below, in its empty line */}
          {plan.length > 0 && (
            <button
              ref={headerAddRef}
              type="button"
              onClick={() => setEditing({ kind: "block" })}
              className="dl-btn dl-btn-ghost dl-headbtn"
            >
              <CalendarClock aria-hidden="true" className="h-3.5 w-3.5" />
              Add a time block
            </button>
          )}
        </div>
      </div>

      {lateOpen && (
        <RunningLate blocks={blocks} events={events} nowMin={liveNowMin} onApply={applyRunningLate} onClose={closeLate} />
      )}

      <ResultLine
        result={result && { ...result, noRoom: leftOver }}
        onTomorrow={tomorrow}
        onUndo={(undo) => {
          undo();
          setResult(null);
          planRef.current?.focus({ preventScroll: true });
        }}
      />

      {plan.length === 0 && (
        <EmptyLine
          className="mt-4"
          action={{
            label: "Add a time block",
            onClick: () => {
              addedFromEmpty.current = true;
              setEditing({ kind: "block" });
            },
          }}
        >
          Nothing planned yet. Add something with a time, such as &ldquo;Deep work at {nextHour % 12 || 12}
          {nextHour < 12 ? "am" : "pm"}&rdquo;.
        </EmptyLine>
      )}

      <div style={ready ? undefined : { visibility: "hidden" }}>
        <DayBands
          layout={phone ? "phone" : "desktop"}
          blocks={blocks}
          events={events}
          tasks={tasks}
          nowMin={liveNowMin}
          nowLabel={formatTimeHHMM(now)}
          currentId={day.current?.id}
          onMove={(id, startMin) => moveTo(id, startMin, pointerDown.current)}
          onPlace={place}
          // A time already gone by is not offered
          startsFor={(minutes) => freeStarts(busyToday(state), minutes, Math.max(liveNowMin, 6 * 60))}
          onRemove={remove}
          onOpen={setSelectedBlockId}
          onOpenEvent={pageShown(state, "calendar") ? () => setActiveView("calendar") : undefined}
        />
      </div>
    </section>
  );
}
