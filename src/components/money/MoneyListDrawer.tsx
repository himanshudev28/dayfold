"use client";

import React, { useRef, useState } from "react";
import { Pencil, Plus, X } from "lucide-react";
import { DeleteButton } from "@/components/shared/DeleteButton";
import { DrawerShell } from "@/components/shared/Drawers";
import { EmptyLine } from "@/components/shared/EmptyLine";
import { formatMoney } from "@/lib/money";
import { removeOwn, restoreItem, type RemovedItem } from "@/lib/remove";
import { usePlanner } from "@/lib/store";

export type MoneyList = "bill" | "jar";

const WORDS = {
  bill: { title: "Bills & subscriptions", add: "Add bill", none: "No bills yet", gone: "Bill deleted" },
  jar: { title: "Savings jars", add: "Add a savings jar", none: "No savings goals yet", gone: "Savings jar deleted" },
} as const;

const ICON_BUTTON =
  "flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center hover:bg-[var(--dl-surface-2)] pointer-coarse:h-11 pointer-coarse:w-11";

/** Every bill or every jar in one place, with edit, delete and add. */
export function MoneyListDrawer({ list, onClose }: { list: MoneyList | null; onClose: () => void }) {
  return (
    <DrawerShell open={list !== null} label={list ? WORDS[list].title : ""} width={460} onClose={onClose}>
      {list && <Body key={list} list={list} onClose={onClose} />}
    </DrawerShell>
  );
}

function Body({ list, onClose }: { list: MoneyList; onClose: () => void }) {
  const { state, change, setEditing, showToast, dismissToast } = usePlanner();
  /** The last deletion, undone from inside the drawer: the keyboard cannot leave it for the pop-up. */
  const [last, setLast] = useState<RemovedItem | null>(null);
  const add = useRef<HTMLButtonElement>(null);
  const words = WORDS[list];
  const rows =
    list === "bill"
      ? state.bills.map((b) => ({ id: b.id, name: b.name, note: `${formatMoney(b.amount)} · due on day ${b.dueDay}` }))
      : state.savingsJars.map((j) => ({ id: j.id, name: j.name, note: `${formatMoney(j.saved)} of ${formatMoney(j.target)}` }));

  /** The form takes this drawer's place. */
  const edit = (id?: string) => {
    onClose();
    setEditing({ kind: list, id });
  };

  const undo = (removed: RemovedItem) => {
    change((s) => restoreItem(s, removed));
    setLast(null);
    dismissToast();
  };

  const remove = (id: string, name: string) => {
    const result = removeOwn(state, list, id);
    if (!result) return;
    change((s) => removeOwn(s, list, id)?.state ?? null);
    setLast(result.removed);
    showToast({
      title: words.gone,
      subtitle: name,
      tone: "coral",
      icon: "heart",
      action: { label: "Undo", run: () => undo(result.removed) },
    });
  };

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-3 px-6 pt-6 pb-2">
        <h2 className="dl-display min-w-0 text-[30px] leading-tight text-[var(--dl-ink)]">{words.title}</h2>
        <button type="button" aria-label="Close" onClick={onClose} className={`${ICON_BUTTON} !rounded-full bg-[var(--dl-surface-2)] text-[var(--dl-ink-3)]`}>
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-6">
        {!rows.length && <EmptyLine>{words.none}</EmptyLine>}
        <ul data-rows className="divide-y divide-[var(--dl-line)]">
          {rows.map((row) => (
            <li key={row.id} className="flex min-h-[56px] items-center gap-2 py-1.5">
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold break-words">{row.name}</span>
                <span className="block text-[12px] text-[var(--dl-ink-3)] tabular-nums">{row.note}</span>
              </span>
              <button type="button" aria-label={`Edit ${row.name}`} title="Edit" onClick={() => edit(row.id)} className={`${ICON_BUTTON} !rounded-lg text-[var(--dl-ink-3)]`}>
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <DeleteButton
                name={row.name}
                small
                onDelete={() => remove(row.id, row.name)}
                last={() => add.current}
                className={`${ICON_BUTTON} !rounded-lg`}
              />
            </li>
          ))}
        </ul>
        <button
          ref={add}
          type="button"
          onClick={() => edit()}
          className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--dl-line-2)] text-[13px] font-semibold text-[var(--dl-ink-2)] hover:border-[var(--dl-primary)] hover:text-[var(--dl-primary)]"
        >
          <Plus className="h-4 w-4" />
          {words.add}
        </button>
        {last && (
          <div role="status" className="mt-auto flex items-center justify-between gap-3 rounded-2xl bg-[var(--dl-surface-2)] px-4 py-2">
            <span className="text-[13px] text-[var(--dl-ink-2)]">{words.gone}</span>
            <button
              type="button"
              onClick={() => {
                // This button goes with its notice: move the focus first, or it falls out of the drawer
                add.current?.focus();
                undo(last);
              }}
              className="dl-btn dl-btn-ghost dl-btn-sm pointer-coarse:min-h-11"
            >
              Undo
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
