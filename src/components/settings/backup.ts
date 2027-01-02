/** When "Download my data" was last used on this device, per planner. Kept here only, never synced. */
import { formatDayMonth, isDateKey, toKey } from "@/lib/dates";

export const backupKey = (owner: string) => `dayfold_last_backup:${owner}`;

export function lastBackup(owner: string): string {
  try {
    const key = window.localStorage.getItem(backupKey(owner)) ?? "";
    return isDateKey(key) ? key : "";
  } catch {
    return "";
  }
}

export function recordBackup(owner: string, now = new Date()): string {
  const key = toKey(now);
  try {
    window.localStorage.setItem(backupKey(owner), key);
  } catch {
    // storage is blocked: the line lasts until the page closes
  }
  return key;
}

export const backupLine = (key: string) =>
  key ? `Last backup saved on ${formatDayMonth(key)} ${key.slice(0, 4)}` : "No backup saved on this device yet";
