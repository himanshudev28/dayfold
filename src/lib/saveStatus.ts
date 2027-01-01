/**
 * The one wording for where the planner's latest edits are. Every line that says
 * "saved" asks here, so no two of them can disagree.
 */
import type { SyncStatus } from "./cloud/sync";
import type { PlannerMode } from "./mode";

const OWN: Record<SyncStatus, string> = {
  // Remembered as signed in, not connected yet
  off: "Saved on this device",
  starting: "Saving...",
  saving: "Saving...",
  saved: "Saved to your account",
  offline: "Offline, will sync",
  paused: "Sync paused, saved on this device",
  // The sync message, where there is room for it, says what went wrong
  error: "Sync paused, saved on this device",
};

/** `failed`: this device could not write the planner, so nothing else may claim it did. */
export function saveWording(mode: PlannerMode, syncStatus: SyncStatus, failed = false): string {
  if (failed) return "Changes are not being saved";
  if (mode === "guest") return "Saved on this device";
  if (mode === "loading") return "Loading your planner...";
  return OWN[syncStatus];
}
