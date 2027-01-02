"use client";

import React, { useRef, useState } from "react";
import { ChevronDown, ChevronUp, Plus } from "lucide-react";
import { DeleteButton } from "@/components/shared/DeleteButton";
import type { Move } from "@/lib/practice/catalog";
import { LIMITS, type MoveEdit } from "@/lib/practice/routines";
import { MovePic } from "./MovePic";

/** Holds what is typed and hands it on when the field is left or Enter is pressed. */
function Draft({
  value,
  onCommit,
  ...input
}: { value: string; onCommit: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value">) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft !== value && draft.trim() !== "") onCommit(draft);
    setDraft(null);
  };
  return (
    <input
      {...input}
      className="dl-input h-11"
      value={draft ?? value}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
    />
  );
}

function Labelled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-[11.5px] font-semibold text-[var(--dl-ink-3)]">
      {label}
      {children}
    </label>
  );
}

const number = { type: "number", inputMode: "numeric" } as const;

const STEP_BUTTON =
  "flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl text-[var(--dl-ink-2)] transition-[transform,background-color] duration-150 hover:bg-[var(--dl-surface-2)] active:scale-[0.97] disabled:cursor-default disabled:opacity-30";

function Row({
  move,
  index,
  count,
  onEdit,
  onShift,
  onRemove,
  last,
}: {
  move: Move;
  index: number;
  count: number;
  onEdit: (edit: MoveEdit) => void;
  onShift: (by: -1 | 1, button: HTMLElement) => void;
  onRemove: () => void;
  last: () => HTMLElement | null;
}) {
  const timed = move.reps === undefined;
  const amount = timed ? move.seconds : move.reps;
  return (
    <li className="dl-card flex flex-col gap-3 p-3 sm:p-4" data-row={move.id}>
      <div className="flex items-end gap-3">
        <MovePic src={move.pic} className="h-11 w-11 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <Labelled label={`Move ${index + 1}`}>
            <Draft value={move.name} maxLength={80} autoComplete="off" onCommit={(name) => onEdit({ name })} />
          </Labelled>
        </div>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid min-w-0 flex-1 basis-[300px] grid-cols-2 gap-2 sm:grid-cols-4">
          <Labelled label="Counted in">
            <select
              className="dl-input h-11 cursor-pointer !px-2"
              value={timed ? "s" : "r"}
              onChange={(e) => onEdit(e.target.value === "s" ? { seconds: 30 } : { reps: 10 })}
            >
              <option value="s">Seconds</option>
              <option value="r">Reps</option>
            </select>
          </Labelled>
          <Labelled label={timed ? "Seconds" : "Reps"}>
            <Draft {...number} min={1} max={timed ? LIMITS.seconds : LIMITS.reps} value={amount ? String(amount) : ""} onCommit={(v) => onEdit(timed ? { seconds: Number(v) } : { reps: Number(v) })} />
          </Labelled>
          <Labelled label="Sets">
            <Draft {...number} min={1} max={LIMITS.sets} value={String(move.sets ?? 1)} onCommit={(v) => onEdit({ sets: Number(v) })} />
          </Labelled>
          <Labelled label="Rest (sec)">
            <Draft {...number} min={0} max={LIMITS.restSec} value={String(move.restSec ?? 0)} onCommit={(v) => onEdit({ restSec: Number(v) })} />
          </Labelled>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" data-by="-1" disabled={index === 0} aria-label={`Move ${move.name} up`} onClick={(e) => onShift(-1, e.currentTarget)} className={STEP_BUTTON}>
            <ChevronUp className="h-5 w-5" aria-hidden="true" />
          </button>
          <button type="button" data-by="1" disabled={index === count - 1} aria-label={`Move ${move.name} down`} onClick={(e) => onShift(1, e.currentTarget)} className={STEP_BUTTON}>
            <ChevronDown className="h-5 w-5" aria-hidden="true" />
          </button>
          <DeleteButton name={move.name} onDelete={onRemove} last={last} className="flex h-11 w-11 items-center justify-center" />
        </div>
      </div>
    </li>
  );
}

export interface NewMove {
  name: string;
  seconds?: number;
  reps?: number;
  sets: number;
  restSec: number;
}

const BLANK = { name: "", unit: "s", amount: "30", sets: "1", rest: "15" };

export function Editor({
  moves,
  onEdit,
  onShift,
  onRemove,
  onAdd,
}: {
  moves: Move[];
  onEdit: (id: string, edit: MoveEdit) => void;
  onShift: (id: string, by: -1 | 1) => void;
  onRemove: (id: string) => void;
  onAdd: (move: NewMove) => void;
}) {
  const [form, setForm] = useState(BLANK);
  const name = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const set = (key: keyof typeof BLANK) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { value } = e.target;
    setForm((f) => ({ ...f, [key]: value, ...(key === "unit" && { amount: value === "s" ? "30" : "10" }) }));
  };

  // The row moves under the finger: the same button keeps the focus, or the other one at an end
  const shift = (id: string, by: -1 | 1) => {
    onShift(id, by);
    requestAnimationFrame(() => {
      const row = list.current?.querySelector(`[data-row="${CSS.escape(id)}"]`);
      const same = row?.querySelector<HTMLButtonElement>(`[data-by="${by}"]`);
      (same && !same.disabled ? same : row?.querySelector<HTMLButtonElement>(`[data-by="${-by}"]`))?.focus();
    });
  };

  return (
    <div className="space-y-3">
      <ol ref={list} data-rows className="space-y-3" aria-label="Moves, in order">
        {moves.map((move, i) => (
          <Row
            key={move.id}
            move={move}
            index={i}
            count={moves.length}
            onEdit={(edit) => onEdit(move.id, edit)}
            onShift={(by) => shift(move.id, by)}
            onRemove={() => onRemove(move.id)}
            last={() => name.current}
          />
        ))}
      </ol>

      <form
        aria-label="Add a move"
        className="dl-card flex flex-col gap-3 p-3 sm:p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!form.name.trim()) return name.current?.focus();
          const amount = Number(form.amount) || (form.unit === "s" ? 30 : 10);
          onAdd({
            name: form.name.trim(),
            ...(form.unit === "s" ? { seconds: amount } : { reps: amount }),
            sets: Number(form.sets) || 1,
            restSec: Number(form.rest) || 0,
          });
          setForm(BLANK);
          name.current?.focus();
        }}
      >
        <Labelled label="New move">
          <input ref={name} className="dl-input h-11" maxLength={80} autoComplete="off" placeholder="Bridge, plank, sun salutation…" value={form.name} onChange={set("name")} />
        </Labelled>
        <div className="flex flex-wrap items-end gap-3">
          <div className="grid min-w-0 flex-1 basis-[300px] grid-cols-2 gap-2 sm:grid-cols-4">
            <Labelled label="Counted in">
              <select className="dl-input h-11 cursor-pointer !px-2" value={form.unit} onChange={set("unit")}>
                <option value="s">Seconds</option>
                <option value="r">Reps</option>
              </select>
            </Labelled>
            <Labelled label={form.unit === "s" ? "Seconds" : "Reps"}>
              <input {...number} className="dl-input h-11" min={1} value={form.amount} onChange={set("amount")} />
            </Labelled>
            <Labelled label="Sets">
              <input {...number} className="dl-input h-11" min={1} max={LIMITS.sets} value={form.sets} onChange={set("sets")} />
            </Labelled>
            <Labelled label="Rest (sec)">
              <input {...number} className="dl-input h-11" min={0} max={LIMITS.restSec} value={form.rest} onChange={set("rest")} />
            </Labelled>
          </div>
          <button type="submit" className="dl-btn dl-btn-primary h-11 px-5">
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add move
          </button>
        </div>
      </form>
    </div>
  );
}
