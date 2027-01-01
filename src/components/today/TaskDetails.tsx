"use client";

import React, { useRef, useState } from "react";
import { Check, Timer, X } from "lucide-react";
import { newId, usePlanner } from "@/lib/store";
import { cardShown } from "@/lib/today/cards";
import { addStep, removeStep, restoreStep, setTaskNote } from "@/lib/today/tasks";
import type { TaskItem } from "@/lib/types";

/** What opens under a task's row: its note, its steps and a sprint on it. */
export function TaskDetails({ task }: { task: TaskItem }) {
  const { state, change, showToast, toggleSubtask, startFocusTimer, resetFocusTimer } = usePlanner();
  const [step, setStep] = useState("");
  const stepField = useRef<HTMLInputElement>(null);
  const running = state.focusTimer.endsAt !== null;
  // A session paused part-way is carried on with the time it has left, never started over
  const { mode, secondsLeft, taskId: timerTask } = state.focusTimer;
  const paused = !running && secondsLeft > 0 && secondsLeft < mode * 60;
  const left = `${String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:${String(secondsLeft % 60).padStart(2, "0")}`;

  const remove = (stepId: string, text: string) => {
    const result = removeStep(state, task.id, stepId);
    if (!result) return;
    // The button goes with its step
    stepField.current?.focus({ preventScroll: true });
    change((s) => removeStep(s, task.id, stepId)?.state ?? s);
    showToast({
      title: "Step removed",
      subtitle: text,
      tone: "coral",
      icon: "heart",
      action: { label: "Undo", run: () => change((s) => restoreStep(s, result.removed)) },
    });
  };

  return (
    <div id={`task-details-${task.id}`} className="anim-in mt-2.5 ml-8 space-y-2 rounded-xl bg-[var(--dl-surface-2)] p-2.5">
      <textarea
        aria-label={`Note for ${task.title}`}
        placeholder="Add a note…"
        rows={2}
        value={task.note ?? ""}
        onChange={(e) => {
          const note = e.target.value;
          change((s) => setTaskNote(s, task.id, note));
        }}
        className="dl-input text-[13px]"
      />

      {Boolean(task.subtasks?.length) && (
        <ul aria-label={`Steps of ${task.title}`}>
          {task.subtasks?.map((st) => (
            <li key={st.id} className="flex items-center gap-1">
              <button
                type="button"
                aria-pressed={st.done}
                onClick={() => toggleSubtask(task.id, st.id)}
                className="flex min-h-8 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg text-left text-[13px] text-[var(--dl-ink-2)] pointer-coarse:min-h-11"
              >
                <span
                  aria-hidden="true"
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                    st.done ? "border-[var(--dl-mint)] bg-[var(--dl-mint)] text-white" : "border-[var(--dl-line-2)] bg-[var(--dl-surface)]"
                  }`}
                >
                  {st.done && <Check className="h-3 w-3" />}
                </span>
                <span className={`min-w-0 break-words ${st.done ? "line-through opacity-60" : ""}`}>{st.text}</span>
              </button>
              <button
                type="button"
                aria-label={`Remove step ${st.text}`}
                onClick={() => remove(st.id, st.text)}
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--dl-ink-3)] hover:text-[var(--dl-coral)] pointer-coarse:h-11 pointer-coarse:w-11"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const text = step.trim();
          if (!text) return;
          const id = newId("st");
          change((s) => addStep(s, task.id, id, text));
          setStep("");
        }}
        className="flex items-center gap-2"
      >
        <input
          ref={stepField}
          aria-label={`New step for ${task.title}`}
          placeholder="Add a step…"
          value={step}
          onChange={(e) => setStep(e.target.value)}
          className="dl-input h-9 flex-1 text-[13px] pointer-coarse:h-11"
        />
        <button type="submit" disabled={!step.trim()} className="dl-btn dl-btn-ghost h-9 shrink-0 px-3 text-[12px] font-semibold pointer-coarse:h-11">
          Add step
        </button>
      </form>

      {!task.done && cardShown(state, "focus") && (running && state.focusTimer.taskId === task.id ? (
        <p role="status" className="text-[12px] font-semibold text-[var(--dl-tone-green)]">The focus timer is running on this task.</p>
      ) : !running && (
        <button
          type="button"
          onClick={() => {
            if (!paused) resetFocusTimer(25);
            startFocusTimer(task.id);
            const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            document.getElementById("today-focus")?.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
          }}
          className="dl-btn dl-btn-ghost h-auto min-h-9 max-w-full gap-1.5 whitespace-normal px-3 py-1.5 text-left text-[12px] font-semibold pointer-coarse:min-h-11"
        >
          <Timer className="h-3.5 w-3.5 shrink-0" />
          {!paused
            ? "Focus on this for 25 minutes"
            : `${timerTask === task.id ? "Resume focus" : "Continue the paused session"} on this (${left} left)`}
        </button>
      ))}
    </div>
  );
}
