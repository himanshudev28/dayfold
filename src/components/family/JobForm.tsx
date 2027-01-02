"use client";

import React, { useRef, useState } from "react";
import { Trash2, X } from "lucide-react";
import { ChoreIcon } from "@/components/family/ChoreIcon";
import { DrawerShell } from "@/components/shared/Drawers";
import { addJob, editJob, removeJob, type JobValues } from "@/lib/family/turns";
import { newId, usePlanner } from "@/lib/store";
import type { TurnChore } from "@/lib/types";

const ICONS: { icon: TurnChore["icon"]; name: string }[] = [
  { icon: "dishes", name: "Dishes" },
  { icon: "pan", name: "Cooking" },
  { icon: "trash", name: "Bins" },
  { icon: "car", name: "Car" },
];

/** `id` names the job being changed; without one the form adds a job. */
export function JobForm({
  open,
  onClose,
  onRowsChanged,
}: {
  open: { id?: string } | null;
  onClose: () => void;
  /** A job was added or deleted, so the button that opened the form may have gone: the card says where focus belongs. */
  onRowsChanged: () => void;
}) {
  return (
    <DrawerShell open={open !== null} label={open?.id ? "Edit job" : "New job"} width={440} onClose={onClose}>
      {open && <Form key={open.id ?? "new"} id={open.id} onClose={onClose} onRowsChanged={onRowsChanged} />}
    </DrawerShell>
  );
}

function Form({ id, onClose, onRowsChanged }: { id?: string; onClose: () => void; onRowsChanged: () => void }) {
  const { state, change, showToast, dismissToast } = usePlanner();
  const [first] = useState<JobValues>(() => {
    const job = state.turnChores.find((c) => c.id === id);
    const current = job && state.family.some((m) => m.id === job.currentId) ? job.currentId : state.family[0].id;
    return { name: job?.name ?? "", icon: job?.icon ?? "dishes", currentId: current };
  });
  const [values, setValues] = useState(first);
  const [problem, setProblem] = useState("");
  /** The form stays on screen while it slides away: a second press must not add a second job. */
  const sent = useRef(false);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (sent.current) return;
    const name = values.name.trim();
    if (!name) return setProblem("Give the job a name.");
    sent.current = true;
    if (id && !state.turnChores.some((c) => c.id === id)) {
      showToast({ title: "Not saved", subtitle: "It was deleted in another window or on another device.", tone: "coral", icon: "heart" });
      return onClose();
    }
    if (id) {
      // Only the fields that were touched, so a pass made meanwhile stands
      const touched = Object.fromEntries(
        Object.entries(values).filter(([key, value]) => value !== first[key as keyof JobValues])
      ) as Partial<JobValues>;
      change((s) => editJob(s, id, touched));
    } else {
      const fresh = newId("tc");
      change((s) => addJob(s, fresh, values));
    }
    showToast({ title: id ? "Changes saved" : "Added", subtitle: name, tone: "green", icon: "check" });
    onClose();
    if (!id) onRowsChanged();
  };

  const remove = () => {
    if (!id || sent.current) return;
    const removed = removeJob(state, id);
    if (!removed) return onClose();
    sent.current = true;
    change((s) => removeJob(s, id)?.state ?? null);
    showToast({
      title: "Job deleted",
      subtitle: removed.gone.name,
      tone: "coral",
      icon: "heart",
      action: {
        label: "Undo",
        run: () => {
          change(removed.undo);
          dismissToast();
        },
      },
    });
    onClose();
    onRowsChanged();
  };

  return (
    <form noValidate className="flex min-h-full flex-1 flex-col" onSubmit={save}>
      <div className="flex shrink-0 items-center justify-between gap-3 px-6 pt-6 pb-2">
        <h2 className="dl-display min-w-0 text-[30px] leading-tight text-[var(--dl-ink)]">{id ? "Edit" : "New"} job</h2>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--dl-surface-2)] text-[var(--dl-ink-2)] transition-colors hover:bg-[var(--dl-line)] pointer-coarse:h-11 pointer-coarse:w-11"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="flex flex-1 flex-col gap-5 p-6">
        <label className="block">
          <span className="dl-eyebrow">Name</span>
          <input
            data-autofocus
            className="dl-input mt-1.5 pointer-coarse:h-11"
            maxLength={120}
            autoComplete="off"
            placeholder="Washing up"
            value={values.name}
            onChange={(e) => {
              setValues({ ...values, name: e.target.value });
              setProblem("");
            }}
          />
        </label>
        <fieldset>
          <legend className="dl-eyebrow">Picture</legend>
          <div className="mt-1.5 grid grid-cols-4 gap-2">
            {ICONS.map(({ icon, name }) => (
              <label
                key={icon}
                className="flex cursor-pointer flex-col items-center gap-1 rounded-2xl border border-[var(--dl-line)] py-2.5 text-[11.5px] font-semibold text-[var(--dl-ink-2)] has-checked:border-[var(--dl-primary)] has-checked:bg-[var(--dl-primary-soft)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-[var(--dl-primary)]"
              >
                <input
                  type="radio"
                  name="job-icon"
                  className="sr-only"
                  checked={values.icon === icon}
                  onChange={() => setValues({ ...values, icon })}
                />
                <ChoreIcon icon={icon} />
                {name}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="block">
          <span className="dl-eyebrow">Whose turn now</span>
          <select
            className="dl-input mt-1.5 cursor-pointer pointer-coarse:h-11"
            value={values.currentId}
            onChange={(e) => setValues({ ...values, currentId: e.target.value })}
          >
            {state.family.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        {problem && (
          <p role="alert" className="text-[13px] font-semibold text-[var(--dl-coral)]">
            {problem}
          </p>
        )}
        <div className="mt-auto flex items-center gap-3">
          {id && (
            <button type="button" onClick={remove} className="dl-btn dl-btn-ghost pointer-coarse:min-h-11">
              <Trash2 className="h-4 w-4" />
              Delete
            </button>
          )}
          <button type="submit" className="dl-btn dl-btn-primary flex-1 pointer-coarse:min-h-11">
            {id ? "Save" : "Add job"}
          </button>
        </div>
      </div>
    </form>
  );
}
