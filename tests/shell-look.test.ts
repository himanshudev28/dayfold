import { describe, expect, it, vi } from "vitest";
import { accentCss, chosenLook, followLook, pageShown, setLook, tickedShare, visiblePages, type Seen } from "../src/lib/look";
import { setPref } from "../src/lib/planner-docs";
import { ACCENTS, type AccentId } from "../src/lib/prefs";
import { createInitialState } from "../src/lib/seed";
import { DARK_START, endDarkStart } from "../src/components/shell/darkStart";

const state = createInitialState("2027-01-02");

describe("hidden pages", () => {
  const hidden = setPref(state, "hiddenPages", ["health", "today", "settings"]);

  it("leaves Today and Settings, and the page's data", () => {
    expect(["today", "health", "settings", "money"].map((id) => pageShown(hidden, id))).toEqual([true, false, true, true]);
    expect(visiblePages(hidden, [{ id: "money" }, { id: "health" }, { id: "today" }])).toEqual([{ id: "money" }, { id: "today" }]);
    expect(hidden.exercises).toBe(state.exercises);
  });

  it("shows everything when nothing was chosen", () => {
    expect(pageShown(state, "health")).toBe(true);
  });
});

describe("following the look", () => {
  const seen = (more: Partial<Seen>): Seen => ({ owner: "guest", look: undefined, theme: "light", systemDark: false, ...more });

  it("leaves a planner with no choice alone", () => {
    expect(followLook(null, seen({ theme: "dark" }))).toBeNull();
    expect(chosenLook(state)).toBeUndefined();
  });

  it("takes a theme button as the choice, with or without one made before", () => {
    expect(followLook(seen({}), seen({ theme: "dark" }))).toEqual({ look: "dark" });
    expect(followLook(seen({ look: "dark", theme: "dark" }), seen({ look: "dark" }))).toEqual({ look: "light" });
    // From automatic, the button ends automatic
    expect(followLook(seen({ look: "auto" }), seen({ look: "auto", theme: "dark" }))).toEqual({ look: "dark" });
  });

  it("moves the theme for a choice, a start and the system", () => {
    expect(followLook(seen({}), seen({ look: "dark" }))).toEqual({ theme: "dark" });
    expect(followLook(null, seen({ look: "light", theme: "dark" }))).toEqual({ theme: "light" });
    expect(followLook(seen({ look: "auto" }), seen({ look: "auto", systemDark: true }))).toEqual({ theme: "dark" });
  });

  it("does not read another window following the system as a button", () => {
    // Its theme arrives after this window has seen the system change
    const before = seen({ look: "auto", systemDark: true });
    expect(followLook(before, seen({ look: "auto", theme: "dark", systemDark: true }))).toBeNull();
  });

  it("starts over when the planner on screen is someone else's", () => {
    expect(followLook(seen({}), seen({ owner: "u1", theme: "dark" }))).toBeNull();
  });

  it("can set the choice and the theme at once", () => {
    const auto = setLook(state, "auto", true);
    expect([chosenLook(auto), auto.theme]).toEqual(["auto", "dark"]);
  });
});

describe("the start-up script", () => {
  const run = (saved: string | null, systemDark: boolean) => {
    vi.useFakeTimers();
    const html = { dataset: {} as Record<string, string> };
    new Function("localStorage", "document", "matchMedia", DARK_START)(
      { getItem: () => saved },
      { documentElement: html },
      () => ({ matches: systemDark }),
    );
    vi.useRealTimers();
    return html.dataset.start;
  };

  it("is dark for dark, and for automatic only on a dark system", () => {
    expect([run("dark", false), run("auto", true), run("auto", false), run(null, true)]).toEqual(["dark", "dark", undefined, undefined]);
  });

  it("is given 'auto' to remember, whatever the theme is now", () => {
    const saved = new Map<string, string>();
    vi.stubGlobal("document", { documentElement: { dataset: {} } });
    vi.stubGlobal("window", { localStorage: { setItem: (k: string, v: string) => saved.set(k, v), removeItem: (k: string) => saved.delete(k) } });
    endDarkStart("light", true);
    expect(saved.get("dayfold_theme")).toBe("auto");
    endDarkStart("light");
    expect(saved.has("dayfold_theme")).toBe(false);
    vi.unstubAllGlobals();
  });
});

describe("accents", () => {
  it("adds nothing for blue, which globals.css already says", () => {
    expect(accentCss("blue")).toBe("");
  });

  it("sets the variables for both themes", () => {
    for (const id of Object.keys(ACCENTS).filter((a) => a !== "blue") as AccentId[]) {
      const [light, dark] = accentCss(id).split('.dl[data-theme="dark"]');
      expect(light).toContain(`--dl-fill:${ACCENTS[id].light.fill};`);
      expect(dark).toContain(`--dl-primary:${ACCENTS[id].dark.primary};`);
      expect(dark).toContain(`--dl-solid:${ACCENTS[id].dark.fill};`);
    }
  });
});

describe("today's list ticked", () => {
  it("counts tasks and the calendar's tasks of today, and is 0 for an empty list", () => {
    const task = (done: boolean) => ({ ...state.tasks[0], done });
    expect(tickedShare({ tasks: [task(true), task(false), task(false), task(true)], calendarEvents: [] }, "2027-01-02")).toBe(50);
    expect(tickedShare({ tasks: [], calendarEvents: [] }, "2027-01-02")).toBe(0);
  });
});
