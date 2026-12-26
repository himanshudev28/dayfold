/** Which notifications this device shows. Kept on the device only, apart from the planner, so it is never synced. */
import { useSyncExternalStore } from "react";
import type { NudgeKind } from "./nudges";

/** "site": pop-ups inside Dayfold while it is open. "phone": alerts from the installed app, also when it is closed. */
export type Channel = "site" | "phone";
export interface ChannelPrefs {
  on: boolean;
  /** Kinds switched off, so a kind added later starts switched on. */
  off: NudgeKind[];
}
export type NotifyPrefs = Record<Channel, ChannelPrefs>;

export const NOTIFY_KEY = "dayfold_notifications";
export const KINDS: NudgeKind[] = ["block", "task", "bill", "birthday", "water", "habit", "focus", "plant"];
export const DEFAULT_PREFS: NotifyPrefs = {
  site: { on: true, off: [] },
  phone: { on: false, off: ["water", "habit", "focus", "plant"] },
};

export const allows = (prefs: NotifyPrefs, channel: Channel, kind: NudgeKind) =>
  prefs[channel].on && !prefs[channel].off.includes(kind);

export function readPrefs(json: string | null): NotifyPrefs {
  let raw: unknown = null;
  try {
    raw = JSON.parse(json ?? "null");
  } catch {
    // unreadable: the defaults
  }
  const channel = (name: Channel): ChannelPrefs => {
    const c = (raw as Partial<NotifyPrefs> | null)?.[name];
    return {
      on: typeof c?.on === "boolean" ? c.on : DEFAULT_PREFS[name].on,
      off: Array.isArray(c?.off) ? KINDS.filter((k) => c.off.includes(k)) : DEFAULT_PREFS[name].off,
    };
  };
  return { site: channel("site"), phone: channel("phone") };
}

let current: NotifyPrefs | null = null;
const listeners = new Set<() => void>();
const load = () => {
  try {
    return readPrefs(window.localStorage.getItem(NOTIFY_KEY));
  } catch {
    return DEFAULT_PREFS;
  }
};
export const getPrefs = () => (current ??= load());

function change(next: NotifyPrefs) {
  current = next;
  try {
    window.localStorage.setItem(NOTIFY_KEY, JSON.stringify(next));
  } catch {
    // storage is blocked: it lasts until the page closes
  }
  listeners.forEach((l) => l());
}
export const setChannel = (channel: Channel, on: boolean) =>
  change({ ...getPrefs(), [channel]: { ...getPrefs()[channel], on } });
export function setKind(channel: Channel, kind: NudgeKind, on: boolean) {
  const prefs = getPrefs();
  const off = prefs[channel].off.filter((k) => k !== kind);
  change({ ...prefs, [channel]: { ...prefs[channel], off: on ? off : [...off, kind] } });
}

export function watchPrefs(listener: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key !== NOTIFY_KEY && e.key !== null) return;
    current = load();
    listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}
export const useNotifyPrefs = () => useSyncExternalStore(watchPrefs, getPrefs, () => DEFAULT_PREFS);
