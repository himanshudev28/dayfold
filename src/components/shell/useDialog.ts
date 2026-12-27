import { useEffect, useRef } from "react";

/** What Tab stops at in a dialog. */
export const FOCUSABLE = ["button", "[href]", 'input:not([type="file"])', "textarea", "select", "[tabindex]"]
  .map((what) => `${what}:not([disabled]):not([tabindex="-1"])`)
  .join(", ");

/**
 * Dialog keyboard behaviour: focus moves in (to [data-autofocus] if there is
 * one), Tab stays inside, Escape closes, and focus returns to the opener.
 * `view` re-places focus when the dialog's content is swapped.
 * `paletteKey` leaves Cmd+K to the planner, for the windows it swaps or closes.
 * A field inside [data-own-escape] gets Escape itself, to end only its edit.
 */
export function useDialog<T extends HTMLElement>(open: boolean, onClose: () => void, view = "", paletteKey = false) {
  const ref = useRef<T>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if ((e.target as HTMLElement).closest?.("[data-own-escape]")) return;
        e.preventDefault();
        e.stopPropagation();
        close.current();
        return;
      }
      if (e.key === "Tab") {
        const items = [...(ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
        if (!items.length) return;
        const at = items.indexOf(document.activeElement as HTMLElement);
        const next = e.shiftKey ? (at <= 0 ? items.length - 1 : at - 1) : (at + 1) % items.length;
        e.preventDefault();
        items[next].focus();
        return;
      }
      // Planner shortcuts would open windows behind this dialog
      const command = e.metaKey || e.ctrlKey;
      const typing = (e.target as HTMLElement).closest?.("input, textarea, select, [contenteditable]");
      if ((command && !paletteKey && e.key.toLowerCase() === "k") || (!command && !typing && e.key.toLowerCase() === "n")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      opener?.focus?.({ preventScroll: true });
    };
  }, [open, paletteKey]);

  useEffect(() => {
    if (!open) return;
    const box = ref.current;
    (box?.querySelector<HTMLElement>("[data-autofocus]") ?? box?.querySelector<HTMLElement>(FOCUSABLE))?.focus({
      preventScroll: true,
    });
  }, [open, view]);

  return ref;
}
