"use client";

import React, { useRef, useState } from "react";
import { Check, Plus, Trash2, X } from "lucide-react";
import { Avatar } from "@/components/family/Avatar";
import { triggerBurst } from "@/components/shared/ConfettiBurst";
import { DrawerShell } from "@/components/shared/Drawers";
import { EmptyLine } from "@/components/shared/EmptyLine";
import { addItem, clearTicked, removeItem, renameItem, setItemDone, type ListName } from "@/lib/family/lists";
import { newId, usePlanner } from "@/lib/store";
import type { FamilyMember, PlannerState } from "@/lib/types";

export type OpenList = { list: ListName; rename?: string };
type Editing = { id: string; text: string; fromCard?: boolean };

const TITLE: Record<ListName, string> = { chores: "Shared chores", groceries: "Groceries" };
const ICON_BUTTON =
  "flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--dl-ink-3)] transition-colors hover:bg-[var(--dl-surface-2)] pointer-coarse:h-11 pointer-coarse:w-11";

/** A whole shared list, beside the page (full screen on a phone). */
export function ListDrawer({
  open,
  family,
  assigneeId,
  onClose,
}: {
  open: OpenList | null;
  family: FamilyMember[];
  /** Who a new item is for, as picked on the card. */
  assigneeId: string;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const names = useRef(new Map<string, HTMLButtonElement>());
  // The rename asked for from the card is taken up each time the drawer opens
  const [seen, setSeen] = useState<OpenList | null>(null);
  const { state, change } = usePlanner();
  if (open !== seen) {
    setSeen(open);
    const item = open?.rename ? state.sharedLists.find((i) => i.id === open.rename) : undefined;
    setEditing(item ? { id: item.id, text: item.text, fromCard: true } : null);
  }
  return (
    <DrawerShell
      open={open !== null}
      label={open ? TITLE[open.list] : ""}
      width={460}
      // Escape, or a press outside, leaves the rewording first: only Escape drops the new words
      onClose={() => {
        if (!editing) return onClose();
        const { id, text } = editing;
        if (window.event?.type !== "keydown") change((s) => renameItem(s, id, text));
        setEditing(null);
        requestAnimationFrame(() => names.current.get(id)?.focus());
      }}
    >
      {open && (
        <Body list={open.list} family={family} assigneeId={assigneeId} editing={editing} setEditing={setEditing} names={names} onClose={onClose} />
      )}
    </DrawerShell>
  );
}

function Body({
  list,
  family,
  assigneeId,
  editing,
  setEditing,
  names,
  onClose,
}: {
  list: ListName;
  family: FamilyMember[];
  assigneeId: string;
  editing: Editing | null;
  setEditing: (next: Editing | null) => void;
  names: React.RefObject<Map<string, HTMLButtonElement>>;
  onClose: () => void;
}) {
  const { state, change, showToast, dismissToast } = usePlanner();
  const [draft, setDraft] = useState("");
  /** The last deletion, undone from inside the drawer: the keyboard cannot leave it for the pop-up. */
  const [last, setLast] = useState<{ words: string; undo: (s: PlannerState) => PlannerState | null } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const undoButton = useRef<HTMLButtonElement>(null);

  const items = state.sharedLists.filter((i) => i.list === list);
  const rows = [...items.filter((i) => !i.done), ...items.filter((i) => i.done)];
  const ticked = items.length - items.filter((i) => !i.done).length;

  const drop = (removed: ReturnType<typeof removeItem>, words: string, act: (s: PlannerState) => PlannerState | null) => {
    if (!removed) return;
    change(act);
    setLast({ words, undo: removed.undo });
    setEditing(null);
    showToast({
      title: words,
      subtitle: removed.gone.length === 1 ? removed.gone[0].text : `${removed.gone.length} items`,
      tone: "coral",
      icon: "heart",
      action: {
        label: "Undo",
        run: () => {
          change(removed.undo);
          setLast(null);
          dismissToast();
        },
      },
    });
    // The pressed button has gone with its row
    requestAnimationFrame(() => undoButton.current?.focus());
  };

  const finish = (save: boolean, refocus: boolean) => {
    if (!editing) return;
    const { id, text } = editing;
    if (save) change((s) => renameItem(s, id, text));
    setEditing(null);
    if (refocus) requestAnimationFrame(() => names.current.get(id)?.focus());
  };

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-3 px-6 pt-6 pb-2">
        <h2 className="dl-display min-w-0 text-[30px] leading-tight text-[var(--dl-ink)]">{TITLE[list]}</h2>
        <button type="button" aria-label="Close" onClick={onClose} className={`${ICON_BUTTON} rounded-full bg-[var(--dl-surface-2)]`}>
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-6">
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.trim()) return;
            const id = newId("sl");
            change((s) => addItem(s, id, list, draft, assigneeId));
            setDraft("");
          }}
        >
          <input
            ref={input}
            // A rename asked for from the card takes the focus instead
            data-autofocus={editing ? undefined : true}
            className="dl-input min-w-0 flex-1 pointer-coarse:h-11"
            placeholder={list === "chores" ? "Add a chore…" : "Add to the shop…"}
            aria-label={`New item on the ${list} list`}
            maxLength={120}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button type="submit" aria-label="Add item" disabled={!draft.trim()} className="dl-btn dl-btn-primary h-10 w-10 shrink-0 px-0 pointer-coarse:h-11 pointer-coarse:w-11">
            <Plus className="h-4 w-4" />
          </button>
        </form>

        {!rows.length && (
          <EmptyLine action={{ label: "Add an item", onClick: () => input.current?.focus() }}>
            Nothing on the {list} list yet
          </EmptyLine>
        )}

        <ul className="divide-y divide-[var(--dl-line)]">
          {rows.map((item) => {
            const who = family.find((m) => m.id === item.assigneeId) ?? family[0];
            return (
              <li key={item.id} className="flex min-h-[52px] items-center gap-2 py-1.5">
                <button
                  type="button"
                  aria-label={`${item.text}: mark ${item.done ? "not done" : "done"}`}
                  onClick={(e) => {
                    if (!item.done) triggerBurst(e, "Done", 760);
                    change((s) => setItemDone(s, item.id, !item.done));
                  }}
                  className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg pointer-coarse:h-11 pointer-coarse:w-11"
                >
                  <span className="dl-check" data-on={item.done}>
                    {item.done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                  </span>
                </button>
                {editing?.id === item.id ? (
                  <form
                    className="flex min-w-0 flex-1 items-center gap-1"
                    onSubmit={(e) => {
                      e.preventDefault();
                      finish(true, true);
                    }}
                    // Saved once focus leaves the field and its Save button together
                    onBlur={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget)) finish(true, false);
                    }}
                  >
                    <input
                      // Asked for from the card, the drawer focuses it once it has noted where focus was
                      autoFocus={!editing.fromCard}
                      data-autofocus
                      className="dl-input min-w-0 flex-1 pointer-coarse:h-11"
                      maxLength={120}
                      aria-label={`Rename ${item.text}`}
                      value={editing.text}
                      onChange={(e) => setEditing({ id: item.id, text: e.target.value })}
                    />
                    <button type="submit" aria-label="Save name" className={ICON_BUTTON} onMouseDown={(e) => e.preventDefault()}>
                      <Check className="h-4 w-4" />
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    ref={(node) => {
                      if (!node) return;
                      names.current.set(item.id, node);
                      return () => void names.current.delete(item.id);
                    }}
                    aria-label={`Rename ${item.text}`}
                    onClick={() => setEditing({ id: item.id, text: item.text })}
                    className={`min-h-9 min-w-0 flex-1 cursor-text rounded-lg text-left text-[14px] font-medium break-words pointer-coarse:min-h-11 ${
                      item.done ? "text-[var(--dl-ink-3)] line-through" : ""
                    }`}
                  >
                    {item.text}
                  </button>
                )}
                <Avatar member={who} size={26} />
                <button
                  type="button"
                  aria-label={`Delete ${item.text}`}
                  onClick={() => drop(removeItem(state, item.id), "Item deleted", (s) => removeItem(s, item.id)?.state ?? null)}
                  className={`${ICON_BUTTON} hover:text-[var(--dl-coral)]`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            );
          })}
        </ul>

        <div className="mt-auto space-y-2 pt-3">
          {last && (
            <div role="status" className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--dl-surface-2)] px-4 py-2">
              <span className="text-[13px] text-[var(--dl-ink-2)]">{last.words}</span>
              <button
                ref={undoButton}
                type="button"
                onClick={() => {
                  change(last.undo);
                  setLast(null);
                  dismissToast();
                  input.current?.focus();
                }}
                className="dl-btn dl-btn-ghost dl-btn-sm pointer-coarse:min-h-11"
              >
                Undo
              </button>
            </div>
          )}
          {ticked > 0 && (
            <button
              type="button"
              onClick={() => drop(clearTicked(state, list), "Ticked items cleared", (s) => clearTicked(s, list)?.state ?? null)}
              className="dl-btn dl-btn-ghost w-full pointer-coarse:min-h-11"
            >
              Clear ticked ({ticked})
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
