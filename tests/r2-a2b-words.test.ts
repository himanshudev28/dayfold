import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { FirstSignInDialog } from "../src/components/shell/Account";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";
import type { SyncStatus } from "../src/lib/cloud/sync";
import type { PlannerMode } from "../src/lib/mode";
import { saveWording } from "../src/lib/saveStatus";

const shown = vi.hoisted(() => ({ planner: {} as Record<string, unknown> }));
vi.mock("@/lib/store", () => ({ usePlanner: () => shown.planner }));

const DEVICE = "Saved on this device";
const ACCOUNT = "Saved to your account";
const PAUSED = "Sync paused, saved on this device";
const LOADING = "Loading your planner...";

describe("the saved line", () => {
  const table: Record<SyncStatus, Record<PlannerMode, string>> = {
    off: { guest: DEVICE, own: DEVICE, loading: LOADING },
    starting: { guest: DEVICE, own: "Saving...", loading: LOADING },
    saving: { guest: DEVICE, own: "Saving...", loading: LOADING },
    saved: { guest: DEVICE, own: ACCOUNT, loading: LOADING },
    offline: { guest: DEVICE, own: "Offline, will sync", loading: LOADING },
    paused: { guest: DEVICE, own: PAUSED, loading: LOADING },
    error: { guest: DEVICE, own: PAUSED, loading: LOADING },
  };
  for (const [status, row] of Object.entries(table)) {
    it(`says what is true while ${status}`, () => {
      for (const [mode, words] of Object.entries(row))
        expect(saveWording(mode as PlannerMode, status as SyncStatus), mode).toBe(words);
    });
  }

  it("claims nothing when this device could not write", () => {
    for (const status of Object.keys(table) as SyncStatus[])
      for (const mode of ["guest", "own", "loading"] as const)
        expect(saveWording(mode, status, true)).toBe("Changes are not being saved");
  });
});

describe("the first sign-in choice", () => {
  const ask = (state: PlannerState, hasGuestChanges: boolean) => {
    shown.planner = { state, firstSignIn: { hasGuestChanges } };
    return renderToStaticMarkup(createElement(FirstSignInDialog));
  };
  const buttons = (html: string) => html.match(/<button[^>]*>.*?<\/button>/g)!;

  for (const changed of [true, false]) {
    it(`offers Start empty first, as the main, focused button (guest changes: ${changed})`, () => {
      const [first, second] = buttons(ask(createInitialState("2027-01-01"), changed));
      expect(first).toContain("Start empty");
      expect(first).toContain("dl-btn-primary");
      expect(first).toContain("data-autofocus");
      expect(second).toContain("Bring what");
      expect(second).not.toContain("data-autofocus");
      expect(second).not.toContain("dl-btn-primary");
    });
  }

  it("says that bringing includes the sample items when the planner began as the demo", () => {
    expect(ask(createInitialState("2027-01-01"), true)).toContain("This includes the sample items.");
    expect(ask(createEmptyState("2027-01-01"), true)).not.toContain("sample items");
  });
});
