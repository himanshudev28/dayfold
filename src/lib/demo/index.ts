/**
 * Every demo that a browser may still hold, oldest first. Today's is
 * `createInitialState` in `../seed`; when it changes, its last form is frozen
 * here (`tests/demo-freeze.test.ts` says how).
 */
import type { PlannerState } from "../types";
import { createDemo as v1 } from "./v1";
import { createDemo as v2 } from "./v2";

export const FROZEN_DEMOS: ((todayKey: string) => PlannerState)[] = [v1, v2];
