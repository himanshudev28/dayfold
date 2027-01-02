import { createElement, isValidElement, type ComponentType, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Mood } from "../src/components/today/Mood";
import { StatTiles } from "../src/components/today/StatTiles";
import { buildItems } from "../src/components/views/CalendarView";
import { FamilyView } from "../src/components/views/FamilyView";
import { HealthView } from "../src/components/views/HealthView";
import { HeroScene } from "../src/components/views/HeroScene";
import { PlansView } from "../src/components/views/PlansView";
import { onDayRequested, requestDay, takeRequestedDay } from "../src/lib/calendar/pendingDay";
import { saveSelf } from "../src/lib/family/self";
import { prefsOf, setPref } from "../src/lib/planner-docs";
import { createInitialState } from "../src/lib/seed";
import { SELF_ID, selfLook } from "../src/lib/selfLook";
import type { PlannerState, ScheduleBlock } from "../src/lib/types";
import { fakePlanner } from "./helpers/planner";

const shown = vi.hoisted(() => ({ planner: {} as Record<string, unknown> }));
vi.mock("@/lib/store", async (load) => ({
  ...(await load<typeof import("../src/lib/store")>()),
  usePlanner: () => shown.planner,
}));

type El = ReactElement<Record<string, unknown> & { children?: ReactNode }>;
const elements = (node: ReactNode): El[] =>
  Array.isArray(node) ? node.flatMap(elements) : isValidElement(node) ? [node as El, ...elements((node as El).props.children)] : [];

const TODAY = "2026-12-27";
const demo = () => createInitialState(TODAY);

function markup(View: ComponentType, state: PlannerState, more: Record<string, unknown> = {}) {
  shown.planner = fakePlanner(state, { greetName: "Arjun", account: null, ...more });
  return renderToStaticMarkup(createElement(View));
}

describe("A day asked of the Calendar", () => {
  it("is heard while listening, and taken once", () => {
    const heard = vi.fn();
    const stop = onDayRequested(heard);
    requestDay("2027-01-09");
    expect(heard).toHaveBeenCalledTimes(1);
    expect(takeRequestedDay()).toBe("2027-01-09");
    expect(takeRequestedDay()).toBeNull();
    stop();
    requestDay("2027-01-10");
    expect(heard).toHaveBeenCalledTimes(1);
    // Nobody was listening: it waits for the Calendar to open
    expect(takeRequestedDay()).toBe("2027-01-10");
  });

  it("is ignored when it is not a date", () => {
    requestDay("tomorrow");
    expect(takeRequestedDay()).toBeNull();
  });
});

describe("Planned blocks in the Calendar", () => {
  const block = (id: string, title: string): ScheduleBlock => ({ id, title, startMin: 600, durationMin: 30, category: "Work", tone: "blue", subtitle: "" });
  const state = (): PlannerState => ({
    ...demo(),
    tasks: [{ id: "a", title: "New name", category: "Work", done: true, duration: "30m", starred: false }],
    laterTasks: [],
    blocks: [block("plan-a", "Old name"), block("plan-gone", "Deleted task")],
  });
  const titles = () =>
    buildItems(state(), TODAY, ["2026-12"]).get(TODAY)!.filter((i) => i.source === "block");

  it("take the task's title and tick, and go with the task", () => {
    expect(titles().map((i) => [i.title, i.done])).toEqual([["New name", true]]);
  });
});

describe("A name and picture chosen in Settings", () => {
  const named = (photo: string) => setPref(setPref(demo(), "name", "Zoya"), "photo", photo);
  const picture = "data:image/png;base64,iVBORw0KGgo=";

  it("are used by the Today avatar, and an empty picture means the initial", () => {
    expect(markup(HeroScene, named(picture))).toContain(`src="${picture}"`);
    const bare = markup(HeroScene, named(""), { account: { uid: "u", name: "Google Name", photo: "https://example.test/g.jpg" } });
    expect(bare).not.toContain("example.test/g.jpg");
    expect(bare).toMatch(/>Z<\/span><\/button>/);
  });

  it("are used by the Family 'You' card", () => {
    const html = markup(FamilyView, named(picture));
    expect(html).toContain("Zoya");
    expect(html).toContain(picture);
  });
});

describe("A hidden page", () => {
  const hidden = (...pages: string[]) => setPref(demo(), "hiddenPages", pages);

  it("takes 'Start workout' away with Practice", () => {
    expect(markup(HealthView, demo())).toContain("Start workout");
    expect(markup(HealthView, hidden("practice"))).not.toContain("Start workout");
  });

  it("takes the Journal link off the mood card", () => {
    expect(markup(Mood, demo())).toContain('href="#journal"');
    expect(markup(Mood, hidden("journal"))).not.toContain('href="#journal"');
  });

  it("takes the birthday off the Coming up tile with Family", () => {
    const name = [...demo().birthdays].sort((a, b) => a.daysLeft - b.daysLeft)[0].name;
    expect(markup(StatTiles, demo())).toContain(name);
    const html = markup(StatTiles, hidden("family"));
    expect(html).not.toContain(name);
    expect(html).not.toContain("No birthdays added");
  });
});

describe("A past review card", () => {
  const reviewed = (word?: string): PlannerState => ({
    ...demo(),
    weeklyReviews: { "2026-12-14": { highlight: "Shipped it", nextFocus: "", word } },
  });

  /** The Plans page with its Review tab pressed, by the page's own handler. */
  function reviewTab(state: PlannerState) {
    let pressed = false;
    return markup(() => {
      const tree = PlansView();
      if (!pressed) {
        pressed = true;
        const tab = elements(tree).find((el) => el.props.role === "tab" && [el.props.children].flat().includes("Review"));
        (tab!.props.onClick as () => void)();
      }
      return tree;
    }, state);
  }

  it("shows the week's word, or 'Saved' with none", () => {
    expect(reviewTab(reviewed("Steadfast"))).toMatch(/>Steadfast<\/span>/);
    expect(reviewTab(reviewed())).toMatch(/>Saved<\/span>/);
  });
});

describe("renaming yourself once a name was chosen in Settings", () => {
  const chosen = () => setPref(createInitialState("2027-01-02"), "name", "Zoya");
  const me = (s: PlannerState) => s.family.find((m) => m.id === SELF_ID)!;

  it("writes the new name to both, and Undo takes both back", () => {
    const start = chosen();
    const saved = saveSelf(start, { name: "Ria", role: "Lead" }, "Zoya")!;
    expect(selfLook(me(saved.state), null, prefsOf(saved.state)).name).toBe("Ria");
    const back = saved.undo(saved.state);
    expect(prefsOf(back).name).toBe("Zoya");
    expect(me(back)).toMatchObject({ name: me(start).name, role: me(start).role });
  });

  it("leaves the names alone when only the role changed", () => {
    const start = chosen();
    const saved = saveSelf(start, { name: "Zoya", role: "Lead" }, "Zoya")!;
    expect(me(saved.state)).toMatchObject({ name: me(start).name, role: "Lead" });
    expect(prefsOf(saved.state).name).toBe("Zoya");
  });

  it("keeps a name chosen since, when undone", () => {
    const saved = saveSelf(chosen(), { name: "Ria", role: "" }, "Zoya")!;
    const later = setPref(saved.state, "name", "Mira");
    expect(prefsOf(saved.undo(later)).name).toBe("Mira");
  });
});
