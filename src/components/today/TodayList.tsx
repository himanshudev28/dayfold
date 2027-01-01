"use client";

import React, { useRef, useState } from "react";
import { Check, ChevronDown, ListChecks, Star } from "lucide-react";
import { triggerBurst } from "@/components/shared/ConfettiBurst";
import { DeleteButton } from "@/components/shared/DeleteButton";
import { EmptyLine } from "@/components/shared/EmptyLine";
import { addDays, formatDayMonth } from "@/lib/dates";
import { formatDuration } from "@/lib/schedule";
import { usePlanner } from "@/lib/store";
import type { ToneKey } from "@/lib/types";

/** Minutes in a length such as "45m", "1h" or "1h 30m"; 0 when it holds none. */
const lengthMin = (text: string) =>
  Number(/([\d.]+)\s*h/.exec(text)?.[1] ?? 0) * 60 + Number(/(\d+)\s*m/.exec(text)?.[1] ?? 0);

/** Tapping a task's title opens its form. */
const EditTitle = ({ title, done, onEdit }: { title: string; done?: boolean; onEdit: () => void }) => (
  <button
    type="button"
    aria-label={`Edit: ${title}`}
    title="Edit"
    onClick={onEdit}
    // The line is set here: one on the wrapper does not reach into a button
    className={`min-w-0 cursor-pointer text-left hover:text-[var(--dl-primary)] hover:underline ${done ? "line-through" : ""}`}
  >
    {title}
  </button>
);

/** A row's quieter buttons: out of the way until the row is pointed at or focused; always there for touch. */
const ON_ROW_HOVER =
  "flex shrink-0 opacity-0 transition-opacity group-hover/row:opacity-100 group-focus-within/row:opacity-100 pointer-coarse:opacity-100";

/** How many rows of "Later today" show before "See all". */
const LATER_ROWS = 3;

const TASK_TONE: Record<string, ToneKey> = {
  Work: "blue",
  Me: "violet",
  Life: "violet",
  Family: "pink",
  Home: "sky",
  Health: "green",
  Money: "sun",
  Trips: "coral",
};

const TaskDot = ({ tone }: { tone: ToneKey }) => (
  <span className="h-1.5 w-1.5 rounded-full" style={{ background: `var(--dl-tone-${tone})` }} />
);

/** The New task field, also where "Add a task" elsewhere on Today sends you. */
export const NEW_TASK_ID = "new-task";

const listTitle = () => document.getElementById("today-list");

/**
 * "Today's list". A hook, not a component: its state and its elements stay part of
 * TodayView's own tree, which is what the view tests walk.
 */
export function useTodayList() {
  const {
    state,
    toggleTask,
    toggleStarTask,
    toggleSubtask,
    addTask,
    deleteTask,
    todayKey,
    toggleCalendarEvent,
    moveCalendarEvent,
    deleteCalendarEvent,
    setEditing,
    hydrated,
  } = usePlanner();

  const [newTask, setNewTask] = useState("");
  const [expandedTask, setExpandedTask] = useState<string | null>(null);
  const [showAllLater, setShowAllLater] = useState(false);
  const newTaskRef = useRef<HTMLInputElement>(null);

  // Tasks added in the Calendar show on their day; a missed one stays until it is ticked
  const calendarTasks = state.calendarEvents.filter(
    (e) => e.kind === "task" && (e.date === todayKey || (e.date < todayKey && !e.done))
  );
  const tasksCount = state.tasks.length + calendarTasks.length;
  const doneTasksCount = [...state.tasks, ...calendarTasks].filter((t) => t.done).length;
  const workLeft = state.tasks.reduce((sum, t) => sum + (t.done ? 0 : lengthMin(t.duration)), 0);
  const tasksPct = Math.round((doneTasksCount / Math.max(1, tasksCount)) * 100);

  const topThree = state.tasks.filter((t) => t.starred);
  const laterToday = state.tasks.filter((t) => !t.starred);
  const laterCount = laterToday.length + calendarTasks.length;
  // A task added while Today is open, here or from Quick Add, must not land out of sight.
  // Counted from the loaded data, so that a reload still starts folded.
  const taskIds = [...state.tasks, ...calendarTasks].map((t) => t.id).join(" ");
  const [seenTaskIds, setSeenTaskIds] = useState<string | null>(null);
  if (hydrated && taskIds !== seenTaskIds) {
    setSeenTaskIds(taskIds);
    const seen = new Set(seenTaskIds?.split(" "));
    if (seenTaskIds !== null && taskIds.split(" ").some((id) => id && !seen.has(id))) setShowAllLater(true);
  }
  const laterShown = showAllLater ? laterToday : laterToday.slice(0, LATER_ROWS);
  const calendarShown = showAllLater ? calendarTasks : calendarTasks.slice(0, LATER_ROWS - laterShown.length);
  return (
    // An empty list stays its own height beside the taller timer
    <div data-rows className={`dl-card p-5 md:p-6 flex flex-col ${tasksCount ? "" : "self-start"}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--dl-soft-violet)] text-[var(--dl-tone-violet)]">
            <ListChecks className="h-[18px] w-[18px]" />
          </span>
          <div>
            <h2 id="today-list" tabIndex={-1} className="dl-label outline-none">Today&apos;s list</h2>
            <p className="text-[13px] text-[var(--dl-ink-2)]">
              {doneTasksCount} of {tasksCount} done
              {workLeft > 0 && ` · about ${formatDuration(workLeft)} of work left`}
            </p>
          </div>
        </div>
        {tasksCount > 0 && (
          <span className="text-[13px] font-bold text-[var(--dl-ink)] tabular-nums">
            {tasksPct}%
          </span>
        )}
      </div>

      {tasksCount > 0 && (
        <div className="mt-4 h-1.5 w-full rounded-full bg-[var(--dl-track)] overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{ width: `${tasksPct}%`, background: "var(--dl-tone-violet)" }}
          />
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!newTask.trim()) return;
          addTask(newTask);
          setNewTask("");
        }}
        className="mt-4 flex items-center gap-2"
      >
        <input
          id={NEW_TASK_ID}
          ref={newTaskRef}
          type="text"
          aria-label="New task"
          placeholder="Add a task and press Enter…"
          value={newTask}
          onChange={(e) => setNewTask(e.target.value)}
          className="dl-input flex-1"
        />
        <button
          type="submit"
          disabled={!newTask.trim()}
          className="dl-btn dl-btn-ghost h-10 shrink-0 px-4 text-[13px] font-semibold"
        >
          Add
        </button>
      </form>

      {tasksCount === 0 ? (
        <EmptyLine className="mt-4" action={{ label: "Add a task", onClick: () => newTaskRef.current?.focus() }}>
          Nothing on the list.
        </EmptyLine>
      ) : (
        <>
        {/* Top Three */}
        <div className="mt-5 flex items-center justify-between">
          <span className="dl-eyebrow">TOP THREE</span>
          <span className="text-[11px] text-[var(--dl-ink-3)]">★ star to promote</span>
        </div>
        <div className="mt-2 divide-y divide-[var(--dl-line)]">
          {topThree.map((task, idx) => (
            <div key={task.id} className="group/row py-2.5 dl-row">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-label={`Toggle ${task.title}`}
                  data-on={task.done}
                  onClick={(e) => {
                    toggleTask(task.id);
                    if (!task.done) triggerBurst(e, "Done! ✨", 760);
                  }}
                  className="dl-check"
                >
                  {task.done && <Check className="h-3 w-3" strokeWidth={3} />}
                </button>
                <div className="min-w-0 flex-1">
                  <div
                    className={`flex items-baseline gap-1.5 text-[14px] leading-[21px] font-medium ${
                      task.done ? "line-through text-[var(--dl-ink-3)]" : "text-[var(--dl-ink)]"
                    }`}
                  >
                    <span className="shrink-0 text-[var(--dl-ink-3)] font-normal">{idx + 1}.</span>
                    <EditTitle title={task.title} done={task.done} onEdit={() => setEditing({ kind: "task", id: task.id })} />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 text-[12px] leading-[18px] text-[var(--dl-ink-3)]">
                    <span className="inline-flex items-center gap-1">
                      <TaskDot tone={TASK_TONE[task.category] ?? "ink"} />
                      {task.category}
                    </span>
                    <span>{task.duration}</span>
                    {task.date && task.date < todayKey && <span>from {task.date === addDays(todayKey, -1) ? "yesterday" : formatDayMonth(task.date)}</span>}
                    {task.subtasks && (
                      <span>
                        ≡ {task.subtasks.filter((s) => s.done).length}/{task.subtasks.length}
                      </span>
                    )}
                    {task.note && <span>· note</span>}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => toggleStarTask(task.id)}
                  aria-label="Unstar task"
                  className="text-[#f5b400] hover:scale-110 transition-transform cursor-pointer p-1"
                >
                  <Star className="h-4 w-4 fill-current" />
                </button>
                <span className={ON_ROW_HOVER}>
                  <DeleteButton name={task.title} last={listTitle} onDelete={() => deleteTask(task.id)} />
                </span>
                {Boolean(task.subtasks?.length) || task.note ? (
                  <button
                    type="button"
                    aria-label={`Details of ${task.title}`}
                    aria-expanded={expandedTask === task.id}
                    onClick={() => setExpandedTask(expandedTask === task.id ? null : task.id)}
                    className="text-[var(--dl-ink-3)] hover:text-[var(--dl-ink)] p-1 cursor-pointer"
                  >
                    <ChevronDown
                      className={`h-4 w-4 transition-transform ${
                        expandedTask === task.id ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                ) : (
                  <span aria-hidden="true" className="w-6 shrink-0" />
                )}
              </div>
              {expandedTask === task.id && (Boolean(task.subtasks?.length) || task.note) && (
                <div className="mt-2.5 ml-8 space-y-1.5 rounded-xl bg-[var(--dl-surface-2)] p-2.5">
                  {task.note && <p className="text-[12px] text-[var(--dl-ink-2)]">{task.note}</p>}
                  {task.subtasks?.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => toggleSubtask(task.id, st.id)}
                      className="flex w-full items-center gap-2 text-left text-[12px] text-[var(--dl-ink-2)] cursor-pointer"
                    >
                      <span
                        className={`h-3.5 w-3.5 rounded flex items-center justify-center border ${
                          st.done
                            ? "bg-[var(--dl-mint)] border-[var(--dl-mint)] text-white"
                            : "border-[var(--dl-line-2)]"
                        }`}
                      >
                        {st.done && <Check className="h-2.5 w-2.5" />}
                      </span>
                      <span className={st.done ? "line-through opacity-60" : ""}>{st.text}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Later Today */}
        <div className="mt-4 dl-eyebrow">LATER TODAY</div>
        <div className="mt-1 divide-y divide-[var(--dl-line)]">
          {laterShown.map((task) => (
            <div key={task.id} className="group/row flex items-center gap-3 py-2.5 dl-row">
              <button
                type="button"
                aria-label={`Toggle ${task.title}`}
                data-on={task.done}
                onClick={() => toggleTask(task.id)}
                className="dl-check"
              >
                {task.done && <Check className="h-3 w-3" strokeWidth={3} />}
              </button>
              <div className="min-w-0 flex-1">
                <div
                  className={`flex text-[14px] leading-[21px] font-medium ${
                    task.done ? "line-through text-[var(--dl-ink-3)]" : "text-[var(--dl-ink)]"
                  }`}
                >
                  <EditTitle title={task.title} done={task.done} onEdit={() => setEditing({ kind: "task", id: task.id })} />
                </div>
                <div className="flex items-center gap-2 text-[12px] leading-[18px] text-[var(--dl-ink-3)]">
                  <span className="inline-flex items-center gap-1">
                    <TaskDot tone={TASK_TONE[task.category] ?? "ink"} />
                    {task.category}
                  </span>
                  <span>{task.duration}</span>
                  {task.date && task.date < todayKey && <span>from {task.date === addDays(todayKey, -1) ? "yesterday" : formatDayMonth(task.date)}</span>}
                </div>
              </div>
              <span className={ON_ROW_HOVER}>
                <button
                  type="button"
                  onClick={() => toggleStarTask(task.id)}
                  aria-label="Promote to top three"
                  className="text-[var(--dl-ink-3)] hover:text-[#f5b400] p-1 cursor-pointer"
                >
                  <Star className="h-4 w-4" />
                </button>
              </span>
              <span className={ON_ROW_HOVER}>
                <DeleteButton name={task.title} last={listTitle} onDelete={() => deleteTask(task.id)} />
              </span>
              <span aria-hidden="true" className="w-6 shrink-0" />
            </div>
          ))}
          {calendarShown.map((task) => (
            <div key={task.id} className="group/row flex items-center gap-3 py-2.5 dl-row">
              <button
                type="button"
                aria-label={`Toggle ${task.title}`}
                data-on={Boolean(task.done)}
                onClick={() => {
                  // A missed one that is ticked now was finished today
                  if (task.date < todayKey) moveCalendarEvent(task.id, todayKey);
                  toggleCalendarEvent(task.id);
                }}
                className="dl-check"
              >
                {task.done && <Check className="h-3 w-3" strokeWidth={3} />}
              </button>
              <div className="min-w-0 flex-1">
                <div
                  className={`flex text-[14px] leading-[21px] font-medium ${
                    task.done ? "line-through text-[var(--dl-ink-3)]" : "text-[var(--dl-ink)]"
                  }`}
                >
                  <EditTitle title={task.title} done={task.done} onEdit={() => setEditing({ kind: "event", id: task.id })} />
                </div>
                <div className="flex items-center gap-2 text-[12px] leading-[18px] text-[var(--dl-ink-3)]">
                  <span className="inline-flex items-center gap-1">
                    <TaskDot tone={task.tone} />
                    {task.category}
                  </span>
                  <span>{task.date < todayKey ? `since ${formatDayMonth(task.date)}` : (task.time ?? "Calendar")}</span>
                </div>
              </div>
              <span className={ON_ROW_HOVER}>
                <DeleteButton name={task.title} last={listTitle} onDelete={() => deleteCalendarEvent(task.id)} />
              </span>
              <span aria-hidden="true" className="w-6 shrink-0" />
            </div>
          ))}
        </div>
        {laterCount > LATER_ROWS && (
          <button
            type="button"
            aria-expanded={showAllLater}
            onClick={() => setShowAllLater((v) => !v)}
            className="mt-2 w-full cursor-pointer rounded-xl py-2 text-[13px] font-semibold text-[var(--dl-primary)] transition-colors hover:bg-[var(--dl-surface-2)]"
          >
            {showAllLater ? "Show fewer" : `See all ${laterCount}`}
          </button>
        )}
        </>
      )}
    </div>
  );
}
