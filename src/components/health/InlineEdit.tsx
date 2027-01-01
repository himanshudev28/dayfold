"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { Pencil } from "lucide-react";

/**
 * A value that is changed where it stands: a button that turns into one field.
 * Enter saves, Escape cancels, and the button gets the focus back.
 */
export function InlineEdit({
  label,
  action,
  value,
  onSave,
  children,
  numeric = false,
  maxLength,
  placeholder,
  className = "",
}: {
  /** The field's name, for a screen reader. */
  label: string;
  /** What the button does, said after what it shows: "rename workout". */
  action: string;
  /** What the field starts with. */
  value: string;
  /** Returns why it was refused, or null once it is done. */
  onSave: (text: string) => string | null;
  /** What the button shows. */
  children: React.ReactNode;
  numeric?: boolean;
  maxLength?: number;
  placeholder?: string;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const button = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const refocus = useRef(false);
  const errorId = useId();
  const open = draft !== null;

  useEffect(() => {
    if (open) input.current?.select();
    else if (refocus.current) button.current?.focus();
    refocus.current = false;
  }, [open]);

  const close = () => {
    refocus.current = true;
    setDraft(null);
    setProblem("");
  };

  if (!open) {
    return (
      <button
        ref={button}
        type="button"
        onClick={() => setDraft(value)}
        className={`group inline-flex min-h-[32px] max-w-full cursor-pointer items-center gap-1.5 rounded-lg px-1.5 text-left transition-colors hover:bg-[var(--dl-surface-2)] pointer-coarse:min-h-[44px] ${className}`}
      >
        <span className="min-w-0 break-words">{children}</span>
        <Pencil aria-hidden="true" className="h-3 w-3 shrink-0 text-[var(--dl-ink-3)]" />
        <span className="sr-only">, {action}</span>
      </button>
    );
  }

  return (
    <form
      className="flex max-w-full flex-wrap items-center justify-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const refused = onSave(draft);
        if (refused) setProblem(refused);
        else close();
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        close();
      }}
    >
      <input
        ref={input}
        aria-label={label}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? errorId : undefined}
        className={`dl-input !min-h-[36px] pointer-coarse:!min-h-[44px] ${numeric ? "!w-[104px]" : "!w-[200px] max-w-full"}`}
        inputMode={numeric ? "numeric" : undefined}
        autoComplete="off"
        maxLength={maxLength}
        placeholder={placeholder}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          setProblem("");
        }}
      />
      <button type="submit" className="dl-btn dl-btn-primary dl-btn-sm pointer-coarse:min-h-[44px]">
        Save
      </button>
      <button type="button" onClick={close} className="dl-btn dl-btn-ghost dl-btn-sm pointer-coarse:min-h-[44px]">
        Cancel
      </button>
      {problem && (
        <p id={errorId} role="alert" className="w-full text-center text-[12px] font-medium text-[var(--dl-coral)]">
          {problem}
        </p>
      )}
    </form>
  );
}
