"use client";

import React, { useId } from "react";
import { CircleAlert } from "lucide-react";

export const NOTE = "text-[13px] text-[var(--dl-ink-2)]";
export const HEADING = "text-[13.5px] font-semibold text-[var(--dl-ink)]";
/** A soft box around one group of controls. */
export const TILE = "rounded-2xl bg-[var(--dl-surface-2)] p-3.5";
export const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dl-primary)]";

export const messageOf = (error: unknown) =>
  error instanceof Error && error.message ? error.message : "That did not work. Please try again.";

export function Switch({
  label,
  on,
  onChange,
  disabled = false,
  busy = false,
}: {
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
  /** Ignores taps but keeps the keyboard focus. */
  busy?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      aria-busy={busy || undefined}
      aria-disabled={busy || undefined}
      disabled={disabled}
      onClick={() => !busy && onChange(!on)}
      className={`flex h-11 w-14 shrink-0 items-center justify-center rounded-xl focus-visible:outline-2 focus-visible:outline-[var(--dl-primary)] ${
        disabled ? "cursor-not-allowed opacity-55" : busy ? "cursor-progress opacity-60" : "cursor-pointer"
      }`}
    >
      <span
        className={`flex h-8 w-[52px] items-center rounded-full border-[1.5px] p-[2.5px] transition-colors duration-200 ${
          on
            ? "border-[var(--dl-fill)] bg-[var(--dl-fill)]"
            : "border-[var(--dl-ink-3)] bg-[var(--dl-surface)]"
        }`}
      >
        <span
          className={`h-6 w-6 rounded-full transition-transform duration-200 ${
            on ? "translate-x-5 bg-[var(--dl-on-fill)]" : "bg-[var(--dl-ink-3)]"
          }`}
        />
      </span>
    </button>
  );
}

/** A name with its switch, in a box of its own. */
export function SwitchRow({
  name,
  note,
  ...toggle
}: { name: string; note?: string } & React.ComponentProps<typeof Switch>) {
  return (
    <li className="flex min-h-[56px] items-center justify-between gap-2 rounded-2xl bg-[var(--dl-surface-2)] py-1 pr-1.5 pl-3.5">
      <span className="min-w-0">
        <span className={`block ${HEADING}`}>{name}</span>
        {note && <span className="block text-[12px] leading-snug text-[var(--dl-ink-3)]">{note}</span>}
      </span>
      <Switch {...toggle} />
    </li>
  );
}

/**
 * One of a few, as native radio buttons: Tab reaches the chosen one and the arrow
 * keys move the choice. The input covers its label, so a tap anywhere picks it.
 */
export function Choice<T extends string | number>({
  legend,
  value,
  options,
  onPick,
  draw,
  className = "grid grid-cols-3 gap-2",
}: {
  legend: string;
  value: T | undefined;
  options: readonly (readonly [T, string])[];
  onPick: (value: T, event: React.MouseEvent) => void;
  /** What stands above the name, for a swatch or an icon. */
  draw?: (value: T, checked: boolean) => React.ReactNode;
  className?: string;
}) {
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className={`mb-2 ${HEADING}`}>{legend}</legend>
      <div className={className}>
        {options.map(([option, label]) => {
          const checked = option === value;
          return (
            <label
              key={option}
              className={`relative flex min-h-[48px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl border-2 px-2 py-2 text-center text-[13.5px] font-semibold text-[var(--dl-ink)] transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--dl-primary)] ${
                checked
                  ? "border-[var(--dl-primary)] bg-[var(--dl-primary-soft)]"
                  : "border-[var(--dl-line)] hover:border-[var(--dl-line-2)]"
              }`}
            >
              <input
                type="radio"
                name={name}
                checked={checked}
                // A click, and an arrow key too, which the browser turns into one: it says where it was made
                onChange={() => {}}
                onClick={(e) => onPick(option, e)}
                className="absolute inset-0 m-0 h-full w-full cursor-pointer appearance-none opacity-0"
              />
              {draw?.(option, checked)}
              <span>{label}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Ink for the words, because coral on white is too faint to read easily. */
export function Problem({ text }: { text: string }) {
  return (
    <p role="alert" className="mt-2 flex items-start gap-1.5 text-[13px] font-semibold text-[var(--dl-ink)]">
      <CircleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dl-coral)]" />
      {text}
    </p>
  );
}
