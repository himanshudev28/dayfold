import { test as base, expect, type Page } from "@playwright/test";
import type { PlannerState } from "../src/lib/types";

export const VIEWS = ["Today", "Calendar", "Plans", "Health", "Money", "Family", "Library", "Journal"] as const;
export const STORAGE_KEY = "dayfold_planner_v3";

/** Every test gets its own browser context (so clean storage) and fails on any console error. */
export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      page.on("pageerror", (e) => errors.push(e.message));
      await use(errors);
      expect(errors, "console errors").toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

/** The planner has read its storage once it has written it back. */
export async function ready(page: Page) {
  await page.waitForFunction((key) => window.localStorage.getItem(key) !== null, STORAGE_KEY);
}

export async function open(page: Page) {
  await page.goto("/");
  await ready(page);
}

export async function goTo(page: Page, view: (typeof VIEWS)[number]) {
  const rail = page.getByRole("navigation", { name: "Primary" });
  await rail.getByRole("button", { name: view, exact: true }).click();
}

/** Starts the app on this planner instead of the demo. A reload keeps what the app saved since. */
export function seedPlanner(page: Page, state: PlannerState) {
  return page.addInitScript(
    ([key, json]) => {
      if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, json);
    },
    [STORAGE_KEY, JSON.stringify(state)],
  );
}

/** Opens Settings by its address. Its heading is drawn only once the app is running. */
export async function openSettings(page: Page) {
  await page.goto("/#settings");
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
  await ready(page);
}

/** Longer than the app waits before writing an edit, for checks that nothing changed. */
export const settle = (page: Page) => page.waitForTimeout(800);

/** The saved planner, as the app wrote it. */
export function saved(page: Page) {
  return page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) ?? "null"), STORAGE_KEY);
}

export async function quickAdd(page: Page, text: string) {
  await page.getByRole("button", { name: "Quick add", exact: true }).click();
  const field = page.getByLabel("What to add");
  await field.fill(text);
  await field.press("Enter");
  // Quick add stays up for the next entry; it is closed here unless it refused the line
  const dialog = page.getByRole("dialog", { name: "Quick add" });
  if (!(await dialog.getByRole("alert").count())) {
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
  return field;
}

/** Visible text plus what a screen reader or tooltip would say. */
export function pageWords(page: Page) {
  return page.evaluate(() => {
    const spoken = [...document.querySelectorAll("[aria-label],[title],[placeholder],[alt]")].flatMap((el) =>
      ["aria-label", "title", "placeholder", "alt"].map((a) => el.getAttribute(a) ?? ""),
    );
    return [document.body.innerText, ...spoken].join("\n");
  });
}
