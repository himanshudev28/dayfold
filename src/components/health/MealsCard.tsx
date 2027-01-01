"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Pencil, Plus, ShoppingBasket } from "lucide-react";
import { triggerBurst } from "@/components/shared/ConfettiBurst";
import { CARD, CardHead } from "@/components/shared/Drawers";
import { EmptyLine } from "@/components/shared/EmptyLine";
import { weekdayIndex } from "@/lib/dates";
import {
  BUILT_IN_MEALS, MEALS_MAX, addMeal, editMeal, groceryList, moveMeal, removeMeal, shownMeals, tickGrocery,
  undoAddMeal, undoEditMeal, undoRemoveMeal, type MealFields,
} from "@/lib/health/meals";
import { usePlanner } from "@/lib/store";
import { MealEditor, type MealEditing } from "./MealEditor";

export function MealsCard() {
  const { state, demo, change, showToast, setPlannedMeals, todayKey } = usePlanner();
  const [editing, setEditing] = useState<MealEditing | null>(null);
  const addButton = useRef<HTMLDivElement>(null);
  // Set when the button that opened the drawer will not be there to go back to:
  // how many meals there are once the change is on screen
  const refocus = useRef<number | null>(null);

  const meals = shownMeals(state, demo);
  const planned = state.plannedMeals;
  const groceries = groceryList(state, meals);
  const todays = BUILT_IN_MEALS[weekdayIndex(todayKey)].id;
  const editedId = editing?.meal?.id;

  // A deleted meal's buttons, and the first "Add", are gone: the keyboard goes to "Add" as it is now
  useEffect(() => {
    // The planner can be drawn a moment after the drawer closes
    if (editing || refocus.current !== meals.length) return;
    refocus.current = null;
    addButton.current?.querySelector("button")?.focus();
  }, [editing, meals.length]);

  const undo = (fn: Parameters<typeof change>[0]) => ({ label: "Undo", run: () => change(fn) });

  const save = (fields: MealFields) => {
    const before = editing?.meal;
    setEditing(null);
    const id = before?.id ?? `meal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const apply = before ? editMeal : addMeal;
    const next = apply(state, demo, id, fields);
    if (next === state) {
      if (before && !meals.some((m) => m.id === before.id)) {
        refocus.current = meals.length;
        showToast({ title: "Not saved", subtitle: "It was deleted in another window or on another device.", tone: "coral", icon: "heart" });
      }
      return;
    }
    if (meals.length === 0) refocus.current = 1;
    const after = shownMeals(next, demo).find((m) => m.id === id)!;
    change((s) => apply(s, demo, id, fields));
    showToast({
      title: before ? "Meal saved" : "Meal added",
      subtitle: after.name,
      tone: "green",
      icon: "check",
      action: undo(before ? (s) => undoEditMeal(s, demo, before, after) : (s) => undoAddMeal(s, demo, id)),
    });
  };

  const remove = () => {
    const at = meals.findIndex((m) => m.id === editedId);
    const meal = meals[at];
    refocus.current = meal ? meals.length - 1 : meals.length;
    setEditing(null);
    if (!meal) return;
    const wasPlanned = planned.includes(meal.id);
    change((s) => removeMeal(s, demo, meal.id));
    showToast({
      title: "Meal deleted",
      subtitle: meal.name,
      tone: "coral",
      icon: "check",
      action: undo((s) => undoRemoveMeal(s, demo, meal, at, wasPlanned)),
    });
  };

  const add = meals.length < MEALS_MAX ? () => setEditing({}) : undefined;

  return (
    <div className={CARD}>
      <CardHead
        icon={ShoppingBasket}
        tone="green"
        title={demo ? "This week's meals" : "Meal ideas"}
        sub={
          <span className="whitespace-normal">
            {meals.length ? "Tap a meal to add it to the list" : "Your meals and the shopping they need"}
          </span>
        }
        right={
          meals.length > 0 && (
            <span className="dl-chip dl-chip-grey tabular-nums">
              {groceries.filter((g) => g.done).length}/{groceries.length} in basket
            </span>
          )
        }
      />
      {meals.length === 0 ? (
        <div ref={addButton} className="my-auto">
          <EmptyLine action={{ label: "Add a meal idea", onClick: () => setEditing({}) }}>No meal ideas yet</EmptyLine>
        </div>
      ) : (
        <>
          {/* The padding keeps a focus ring inside the scrolling row */}
          <div className="-m-1 flex gap-2 overflow-x-auto p-1">
            {meals.map((m) => {
              const on = planned.includes(m.id);
              const day = demo ? BUILT_IN_MEALS.find((b) => b.id === m.id)?.day : undefined;
              return (
                <div
                  key={m.id}
                  className="flex w-[104px] shrink-0 flex-col rounded-2xl border transition-colors"
                  style={{
                    borderColor: on ? "transparent" : "var(--dl-line)",
                    background: on ? "var(--dl-mint-soft)" : "var(--dl-surface)",
                  }}
                >
                  <motion.button
                    type="button"
                    aria-pressed={on}
                    title={on ? "In the plan. Tap to drop it." : "Tap to add to the plan"}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => setPlannedMeals(on ? planned.filter((x) => x !== m.id) : [...planned, m.id])}
                    className="min-h-[44px] flex-1 cursor-pointer rounded-2xl p-2.5 pb-1 text-left"
                  >
                    {/* A weekday would make it this person's own plan */}
                    {day && (
                      <span
                        className="block text-[11px] font-bold tracking-wider uppercase"
                        style={{ color: m.id === todays ? "var(--dl-primary)" : "var(--dl-ink-3)" }}
                      >
                        {day}
                      </span>
                    )}
                    <span
                      className={`mt-0.5 line-clamp-2 text-[12.5px] leading-snug font-semibold break-words ${
                        on ? "" : "text-[var(--dl-ink-3)]"
                      }`}
                    >
                      {m.name}
                    </span>
                  </motion.button>
                  <button
                    type="button"
                    aria-label={`Edit ${m.name}`}
                    title="Edit, move or delete"
                    onClick={() => setEditing({ meal: m })}
                    className="flex h-7 w-full cursor-pointer items-center justify-end rounded-2xl px-2.5 text-[var(--dl-ink-3)] transition-colors hover:text-[var(--dl-ink)] pointer-coarse:h-11"
                  >
                    <Pencil aria-hidden="true" className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>
          {add && (
            <div ref={addButton}>
              <button type="button" onClick={add} className="dl-btn dl-btn-ghost dl-btn-sm mt-3 pointer-coarse:min-h-[44px]">
                <Plus className="h-3.5 w-3.5" />
                Add a meal idea
              </button>
            </div>
          )}
          <p className="dl-eyebrow mt-4 mb-2">Grocery list · made from the plan</p>
          {groceries.length === 0 && (
            <p className="py-3 text-[13px] text-[var(--dl-ink-3)]">Tap a meal above and its groceries land here.</p>
          )}
          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
            <AnimatePresence initial={false} mode="popLayout">
              {groceries.map(({ text, done }) => (
                <motion.div
                  layout
                  key={text}
                  className="min-w-0"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.15 } }}
                  transition={{ type: "spring", stiffness: 360, damping: 30 }}
                >
                  <button
                    type="button"
                    aria-pressed={done}
                    onClick={(e) => {
                      change((s) => tickGrocery(s, text));
                      if (!done) triggerBurst(e, "In the basket", 740);
                    }}
                    className="dl-row flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-xl px-2 py-1.5 text-left hover:bg-[var(--dl-surface-2)] pointer-coarse:min-h-[44px]"
                  >
                    <span className="dl-check" data-on={done}>
                      {done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                    </span>
                    <span
                      className={`truncate text-[13.5px] ${done ? "text-[var(--dl-ink-3)] line-through" : "font-medium"}`}
                    >
                      {text}
                    </span>
                  </button>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </>
      )}
      <MealEditor
        editing={editing}
        at={meals.findIndex((m) => m.id === editedId)}
        count={meals.length}
        onSave={save}
        onMove={(by) => editedId && change((s) => moveMeal(s, demo, editedId, by))}
        onDelete={remove}
        onClose={() => setEditing(null)}
      />
    </div>
  );
}
