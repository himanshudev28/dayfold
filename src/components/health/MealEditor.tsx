"use client";

import React, { useState } from "react";
import { ArrowLeft, ArrowRight, Trash2, X } from "lucide-react";
import { DrawerShell } from "@/components/shared/Drawers";
import type { Meal } from "@/lib/extras";
import { MEAL_NAME_MAX, ingredientProblem, readIngredients, type MealFields } from "@/lib/health/meals";

export interface MealEditing {
  /** Not there for a new one. */
  meal?: Meal;
}

export function MealEditor({
  editing,
  at,
  count,
  onSave,
  onMove,
  onDelete,
  onClose,
}: {
  editing: MealEditing | null;
  /** Where the meal being edited stands, from 0. */
  at: number;
  count: number;
  onSave: (fields: MealFields) => void;
  onMove: (by: -1 | 1) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const label = editing?.meal ? "Edit meal idea" : "New meal idea";
  return (
    <DrawerShell open={!!editing} label={label} width={440} onClose={onClose}>
      {editing && (
        <Form
          key={editing.meal?.id ?? "new"}
          title={label}
          meal={editing.meal}
          at={at}
          count={count}
          onSave={onSave}
          onMove={onMove}
          onDelete={onDelete}
          onClose={onClose}
        />
      )}
    </DrawerShell>
  );
}

function Form({
  title,
  meal,
  at,
  count,
  onSave,
  onMove,
  onDelete,
  onClose,
}: {
  title: string;
  meal?: Meal;
  at: number;
  count: number;
  onSave: (fields: MealFields) => void;
  onMove: (by: -1 | 1) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(meal?.name ?? "");
  const [ingredients, setIngredients] = useState(meal?.ingredients.join("\n") ?? "");
  const [problem, setProblem] = useState("");

  const move = (by: -1 | 1, text: string, off: boolean) => (
    <button
      type="button"
      // Stays in the tab order at either end, so the focus is not lost there
      aria-disabled={off}
      onClick={() => !off && onMove(by)}
      className={`dl-btn dl-btn-ghost dl-btn-sm pointer-coarse:min-h-[44px] ${off ? "opacity-40" : ""}`}
    >
      {by < 0 && <ArrowLeft className="h-3.5 w-3.5" />}
      {text}
      {by > 0 && <ArrowRight className="h-3.5 w-3.5" />}
    </button>
  );

  return (
    <form
      noValidate
      className="flex flex-1 flex-col gap-4 p-5 sm:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return setProblem("Give the meal a name.");
        const over = ingredientProblem(ingredients);
        if (over) return setProblem(over);
        onSave({ name, ingredients: readIngredients(ingredients) });
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="dl-display text-[26px] leading-tight text-[var(--dl-ink)]">{title}</h2>
        <button type="button" aria-label="Close" onClick={onClose} className="dl-btn dl-btn-ghost h-11 w-11 !px-0">
          <X className="h-4 w-4" />
        </button>
      </div>
      <label className="block">
        <span className="dl-eyebrow">Name</span>
        <input
          data-autofocus
          className="dl-input mt-1.5"
          autoComplete="off"
          maxLength={MEAL_NAME_MAX}
          placeholder="Dal and rice, poha…"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setProblem("");
          }}
        />
      </label>
      <label className="block">
        <span className="dl-eyebrow">Ingredients</span>
        <textarea
          className="dl-input mt-1.5 min-h-[140px]"
          value={ingredients}
          onChange={(e) => {
            setIngredients(e.target.value);
            setProblem("");
          }}
        />
        <span className="mt-1 block text-[12px] text-[var(--dl-ink-3)]">One on each line, or with commas between. They make the grocery list.</span>
      </label>
      {meal && count > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          {move(-1, "Move earlier", at === 0)}
          {move(1, "Move later", at === count - 1)}
          <span role="status" className="text-[12px] text-[var(--dl-ink-3)] tabular-nums">
            {at + 1} of {count}
          </span>
        </div>
      )}
      <div className="mt-auto pt-2">
        <p role="alert" className="mb-2 min-h-[20px] text-[13px] font-medium text-[var(--dl-coral)]">
          {problem}
        </p>
        <div className="flex gap-2">
          <button type="submit" className="dl-btn dl-btn-primary min-h-[44px] flex-1">
            {meal ? "Save" : "Add meal"}
          </button>
          {meal && (
            <button
              type="button"
              aria-label="Delete meal idea"
              onClick={onDelete}
              className="dl-btn dl-btn-ghost h-11 w-11 !px-0 hover:!text-[var(--dl-coral)]"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </form>
  );
}
