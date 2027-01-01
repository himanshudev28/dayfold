"use client";

import React, { useRef, useState } from "react";
import { X } from "lucide-react";
import { DrawerShell } from "@/components/shared/Drawers";
import {
  MAX_NIGHTS, PICTURE_NAMES, TRIP_PICTURES, draftProblem, type TripDraft,
} from "@/lib/plans/trips";
import { TripArt } from "./TripArt";

/** What is being edited: `tripId` null for a new trip. `n` tells one opening from the next. */
export interface TripEditing {
  tripId: string | null;
  draft: TripDraft;
  n: number;
}

export function TripForm({
  open, editing, today, onSave, onClose,
}: {
  open: boolean;
  editing: TripEditing | null;
  today: string;
  onSave: (draft: TripDraft) => void;
  onClose: () => void;
}) {
  return (
    <DrawerShell open={open} label={editing?.tripId ? "Edit trip" : "New trip"} width={500} onClose={onClose}>
      {editing && <Form key={editing.n} editing={editing} today={today} onSave={onSave} onClose={onClose} />}
    </DrawerShell>
  );
}

function Form({
  editing, today, onSave, onClose,
}: {
  editing: TripEditing;
  today: string;
  onSave: (draft: TripDraft) => void;
  onClose: () => void;
}) {
  const isNew = editing.tripId === null;
  const [fields, setFields] = useState({ ...editing.draft, nights: String(editing.draft.nights) });
  const [problem, setProblem] = useState("");
  /** The form stays while it slides away: a second press must not add a second trip. */
  const sent = useRef(false);
  const set = (patch: Partial<typeof fields>) => {
    setFields((f) => ({ ...f, ...patch }));
    setProblem("");
  };

  return (
    <form
      noValidate
      className="flex min-h-full flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        if (sent.current) return;
        const draft = { ...fields, nights: fields.nights.trim() === "" ? 0 : Number(fields.nights) };
        const wrong = draftProblem(draft, today, isNew);
        if (wrong) return setProblem(wrong);
        sent.current = true;
        onSave(draft);
      }}
    >
      <div className="flex shrink-0 items-center justify-between gap-3 px-6 pt-6 pb-2">
        <h2 className="dl-display min-w-0 text-[30px] leading-tight text-[var(--dl-ink)]">{isNew ? "New trip" : "Edit trip"}</h2>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--dl-surface-2)] text-[var(--dl-ink-2)] transition-colors hover:bg-[var(--dl-line)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex flex-1 flex-col gap-5 p-6">
        <label className="block">
          <span className="dl-eyebrow">Name</span>
          <input data-autofocus className="dl-input mt-1.5" maxLength={80} autoComplete="off" placeholder="Goa trip, cousin's wedding…"
            value={fields.title} onChange={(e) => set({ title: e.target.value })} />
        </label>
        <label className="block">
          <span className="dl-eyebrow">Place</span>
          <input className="dl-input mt-1.5" maxLength={80} autoComplete="off" placeholder="Optional"
            value={fields.location} onChange={(e) => set({ location: e.target.value })} />
        </label>
        <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-3">
          <label className="block min-w-0">
            <span className="dl-eyebrow">First day</span>
            <input type="date" className="dl-input mt-1.5" min={isNew ? today : undefined}
              value={fields.start} onChange={(e) => set({ start: e.target.value })} />
          </label>
          <label className="block min-w-0">
            <span className="dl-eyebrow">Nights</span>
            <input type="number" inputMode="numeric" min={0} max={MAX_NIGHTS} className="dl-input mt-1.5"
              value={fields.nights} onChange={(e) => set({ nights: e.target.value })} />
          </label>
        </div>

        <fieldset>
          <legend className="dl-eyebrow">Picture</legend>
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {TRIP_PICTURES.map((picture) => (
              <label key={picture} className="block cursor-pointer">
                <input type="radio" name="trip-picture" className="peer sr-only" value={picture}
                  checked={fields.picture === picture} onChange={() => set({ picture })} />
                <span className="block overflow-hidden rounded-xl border-2 border-transparent transition-colors peer-checked:border-[var(--dl-primary)] peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--dl-primary)] peer-focus-visible:ring-offset-2">
                  <span className="dl-light block h-[64px]">
                    <TripArt picture={picture} variant={0} id={`pick-${picture}`} />
                  </span>
                </span>
                <span className="mt-1 block text-center text-[12px] font-semibold text-[var(--dl-ink-2)] peer-checked:text-[var(--dl-ink)]">
                  {PICTURE_NAMES[picture]}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <label className="block">
          <span className="dl-eyebrow">Packing list</span>
          <textarea className="dl-input mt-1.5 min-h-[110px]" placeholder="One thing per line" maxLength={2000}
            value={fields.packing} onChange={(e) => set({ packing: e.target.value })} />
        </label>
      </div>

      <div className="shrink-0 px-6 pb-6">
        {problem && (
          <p role="alert" className="mb-3 text-[13px] font-semibold text-[var(--dl-coral)]">{problem}</p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="dl-btn dl-btn-ghost h-11 px-4">Cancel</button>
          <button type="submit" className="dl-btn dl-btn-primary h-11 px-5">{isNew ? "Add trip" : "Save"}</button>
        </div>
      </div>
    </form>
  );
}
