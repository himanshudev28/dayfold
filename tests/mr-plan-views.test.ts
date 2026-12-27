import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { createEmptyState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";
import { PlansView } from "../src/components/views/PlansView";

const shown = vi.hoisted(() => ({ planner: {} as Record<string, unknown> }));
vi.mock("@/lib/store", async (load) => ({
  ...(await load<typeof import("../src/lib/store")>()),
  usePlanner: () => shown.planner,
}));

const TODAY = "2026-12-27";

/** The page as text, with every tag taken out. */
function page(View: ComponentType, state: PlannerState) {
  const html = markup(View, state);
  return html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
}

function markup(View: ComponentType, state: PlannerState) {
  // Every action the page asks for does nothing
  shown.planner = new Proxy({ state, todayKey: state.currentDate, greetName: "" } as Record<string, unknown>, {
    get: (known, name: string) => (name in known ? known[name] : () => {}),
  });
  return renderToStaticMarkup(createElement(View));
}

describe("Plans without a goal", () => {
  it("offers a new goal, and nothing to open that has no id", () => {
    const text = page(PlansView, createEmptyState(TODAY));
    expect(text).toContain("No goals yet");
    expect(text).toContain("New goal");
    expect(text).not.toContain("|Open|");
  });
});
