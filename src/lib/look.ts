/**
 * What the shell does with the person's choices: which pages show, light or dark,
 * and the accent colour. Pure.
 */
import { prefsOf, setPref } from "./planner-docs";
import { ACCENTS, keptDoc, type AccentColors, type AccentId, type Look } from "./prefs";
import type { PlannerState, ThemeMode } from "./types";

/* ---------- pages ---------- */

/** Whether the page with this id is shown. Today and Settings always are. A hidden page keeps its data. */
export const pageShown = (state: Pick<PlannerState, "prefs">, id: string): boolean =>
  !prefsOf(state).hiddenPages.includes(id);

/** The pages that are shown, in the order given. */
export function visiblePages<T extends { id: string }>(state: Pick<PlannerState, "prefs">, pages: readonly T[]): T[] {
  const { hiddenPages } = prefsOf(state);
  return pages.filter((p) => !hiddenPages.includes(p.id));
}

/* ---------- light, dark, automatic ---------- */

export const DARK_QUERY = "(prefers-color-scheme: dark)";

/** The look that was chosen, or undefined when none was: the screen's own theme then stands. */
export function chosenLook(state: Pick<PlannerState, "prefs">): Look | undefined {
  const look = keptDoc(state.prefs).set.look;
  return look === "light" || look === "dark" || look === "auto" ? look : undefined;
}

export const themeFor = (look: Look, systemDark: boolean): ThemeMode =>
  look === "auto" ? (systemDark ? "dark" : "light") : look;

/** The planner with this look chosen and its theme already showing. */
export function setLook(state: PlannerState, look: Look, systemDark: boolean): PlannerState {
  const next = setPref(state, "look", look);
  const theme = themeFor(look, systemDark);
  return next.theme === theme ? next : { ...next, theme };
}

export interface Seen {
  /** Whose planner it is. */
  owner: string;
  look: Look | undefined;
  theme: ThemeMode;
  systemDark: boolean;
}

/**
 * Keeps the choice and the screen's theme together. `theme` alone can be changed
 * by any theme button (the store's toggleTheme): that is a new choice. Anything
 * else that leaves the two apart (a choice made or synced, the system changing,
 * a start) moves the theme. Null when there is nothing to write.
 */
export function followLook(previous: Seen | null, now: Seen): { theme: ThemeMode } | { look: ThemeMode } | null {
  const before = previous && previous.owner === now.owner ? previous : null;
  const toggled = before !== null && before.theme !== now.theme && before.look === now.look;
  const wanted = now.look === undefined ? now.theme : themeFor(now.look, now.systemDark);
  if (now.theme === wanted) return toggled && now.look === undefined ? { look: now.theme } : null;
  return toggled && before.systemDark === now.systemDark ? { look: now.theme } : { theme: wanted };
}

/* ---------- accent ---------- */

const variables = (c: AccentColors) =>
  `--dl-primary:${c.primary};--dl-primary-2:${c.primary2};--dl-primary-soft:${c.soft};` +
  `--dl-fill:${c.fill};--dl-fill-hover:${c.fillHover};--dl-on-fill:${c.onFill};`;

/**
 * The style rules that put an accent over the colours in globals.css, for both
 * themes. Empty for blue, which is what globals.css already says.
 */
export function accentCss(id: AccentId): string {
  if (id === "blue") return "";
  const { light, dark } = ACCENTS[id];
  // --dl-solid is ink on a light page, and the accent's filled shade on a dark one
  return `.dl,.dl .dl-light{${variables(light)}}.dl[data-theme="dark"]{${variables(dark)}--dl-solid:${dark.fill};}`;
}

/* ---------- the rail's picture ---------- */

/** How much of today's list is ticked, in whole percent: the same things Today's list counts. */
export function tickedShare(state: Pick<PlannerState, "tasks" | "calendarEvents">, today: string): number {
  const all = [
    ...state.tasks,
    ...state.calendarEvents.filter((e) => e.kind === "task" && (e.date === today || (e.date < today && !e.done))),
  ];
  return Math.round((all.filter((t) => t.done).length / Math.max(1, all.length)) * 100);
}
