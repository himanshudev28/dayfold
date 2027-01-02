/**
 * The one fake store for tests that draw a view. `mode` and `demo` are worked out
 * as the real store does (src/lib/mode.ts), so no test can show a view a demo
 * flag the app would not give it.
 */
import { plannerMode, showsDemo, type PlannerMode } from "../../src/lib/mode";
import type { PlannerState } from "../../src/lib/types";

export interface FakePlanner extends Record<string, unknown> {
  state: PlannerState;
  /** "guest", or the user id of a signed-in planner. */
  owner: string;
  readonly mode: PlannerMode;
  readonly demo: boolean;
}

/** What a view reads. `more` adds to it; `owner` there makes it a signed-in planner. */
export function fakePlanner(state: PlannerState, more: Record<string, unknown> = {}): FakePlanner {
  return {
    state,
    owner: "guest",
    todayKey: state.currentDate,
    greetName: "",
    // Getters, so a test that swaps `state` gets the flags of the new one
    get mode() {
      return plannerMode({ owner: this.owner, account: null, signedInHint: false, syncStatus: "off" });
    },
    get demo() {
      return showsDemo(this.mode, this.state);
    },
    ...more,
  };
}

/**
 * A planner whose `change` really applies the pure function, as the store's does,
 * so a test can click through a view and read the planner afterwards.
 */
export function livePlanner(state: PlannerState, more: Record<string, unknown> = {}): FakePlanner {
  const planner: FakePlanner = fakePlanner(state, {
    change: (fn: (s: PlannerState) => PlannerState | null) => {
      planner.state = fn(planner.state) ?? planner.state;
    },
    showToast: () => {},
    ...more,
  });
  return planner;
}

/** The same, where any action the view asks for is handed to `record` as [name, ...arguments]. */
export function recordingPlanner(
  state: PlannerState,
  record: (call: unknown[]) => void,
  more: Record<string, unknown> = {},
): FakePlanner {
  return new Proxy(fakePlanner(state, more), {
    get: (known, name: string) => (name in known ? known[name] : (...args: unknown[]) => record([name, ...args])),
  });
}
