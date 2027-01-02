"use client";

import React, { useRef, useState } from "react";
import { X } from "lucide-react";
import { DrawerShell } from "@/components/shared/Drawers";
import { saveSelf } from "@/lib/family/self";
import { MAX_NAME } from "@/lib/prefs";
import { SELF_ID } from "@/lib/selfLook";
import { usePlanner } from "@/lib/store";

/** The "You" card's form once a name was chosen in Settings. `name` is what the card says. */
export function SelfForm({ open, name, onClose }: { open: boolean; name: string; onClose: () => void }) {
  return (
    <DrawerShell open={open} label="Edit family member" width={500} onClose={onClose}>
      {open && <Form name={name} onClose={onClose} />}
    </DrawerShell>
  );
}

function Form({ name, onClose }: { name: string; onClose: () => void }) {
  const { state, change, showToast, account, saveName } = usePlanner();
  const [first] = useState(() => ({ name, role: state.family.find((m) => m.id === SELF_ID)?.role ?? "" }));
  const [fields, setFields] = useState(first);
  const [problem, setProblem] = useState("");
  /** The form stays on screen while it slides away: a second press must not save again. */
  const sent = useRef(false);

  /** The greeting reads the account's name, so that follows, as it does from Settings. */
  const tellAccount = (to: string) => {
    if (!account) return;
    saveName(to).catch(() =>
      showToast({ title: "Account name not changed", subtitle: "Your planner has it. Check the connection.", tone: "coral", icon: "heart" }),
    );
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (sent.current) return;
    const values = { name: fields.name.trim().replace(/\s+/g, " "), role: fields.role.trim() };
    if (!values.name) return setProblem("Give them a name.");
    // A field left alone takes what is there now: another window may have changed it
    if (fields.name === first.name) values.name = name;
    const before = fields.name === first.name ? name : first.name;
    const saved = saveSelf(state, values, before);
    sent.current = true;
    onClose();
    if (!saved) return;
    change((s) => saveSelf(s, values, before)?.state ?? null);
    if (values.name !== before) tellAccount(values.name);
    showToast({
      title: "Changes saved",
      subtitle: values.name,
      tone: "green",
      icon: "check",
      action: {
        label: "Undo",
        run: () => {
          change(saved.undo);
          if (values.name !== before) tellAccount(before);
        },
      },
    });
  };

  const field = (key: "name" | "role") => ({
    value: fields[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const { value } = e.target;
      setFields((f) => ({ ...f, [key]: value }));
      setProblem("");
    },
  });

  return (
    <form noValidate className="flex min-h-full flex-1 flex-col" onSubmit={save}>
      <div className="flex shrink-0 items-center justify-between gap-3 px-6 pt-6 pb-2">
        <h2 className="dl-display min-w-0 text-[30px] leading-tight text-[var(--dl-ink)]">Edit family member</h2>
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
          <input data-autofocus className="dl-input mt-1.5" maxLength={MAX_NAME} autoComplete="off" {...field("name")} />
        </label>
        <label className="block">
          <span className="dl-eyebrow">Who they are</span>
          <input className="dl-input mt-1.5" maxLength={60} autoComplete="off" placeholder="Optional: Dad, sister, flatmate…" {...field("role")} />
        </label>
        {problem && <p role="alert" className="text-[13px] font-semibold text-[var(--dl-tone-coral)]">{problem}</p>}
      </div>
      <div className="flex shrink-0 justify-end gap-2 px-6 pb-6">
        <button type="button" onClick={onClose} className="dl-btn dl-btn-ghost min-h-11">Cancel</button>
        <button type="submit" className="dl-btn dl-btn-primary min-h-11">Save</button>
      </div>
    </form>
  );
}
