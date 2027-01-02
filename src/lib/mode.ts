/** Whose planner is on screen: a real account, the demo, or neither yet. No React, no storage. */
import type { SyncStatus } from "./cloud/sync";
import { demoDay } from "./day";
import type { PlannerState } from "./types";

export type PlannerMode = "guest" | "own" | "loading";

/**
 * `own` is a signed-in user's planner. `loading` is the guest planner held where
 * an account's is expected: nothing in it may be shown as theirs.
 */
export function plannerMode({
  owner,
  account,
  signedInHint,
  syncStatus,
}: {
  /** "guest" or the user id the planner on screen is stored under. */
  owner: string;
  account: object | null;
  /** Someone was signed in here and has not signed out; see `wasSignedIn`. */
  signedInHint: boolean;
  syncStatus: SyncStatus;
}): PlannerMode {
  if (owner !== "guest") return "own";
  return account || signedInHint || syncStatus === "starting" ? "loading" : "guest";
}

/** The demo's own extras are shown only to a guest whose planner began as the demo. */
export const showsDemo = (mode: PlannerMode, state: Pick<PlannerState, "days" | "monthBaseline">) =>
  mode === "guest" && demoDay(state) !== null;
