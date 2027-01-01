/* The person's choices across the shell: hidden pages, light/dark/automatic, accent. */
import type { Page } from "@playwright/test";
import { toKey } from "../src/lib/dates";
import { setPref } from "../src/lib/planner-docs";
import { ACCENTS, type AccentId } from "../src/lib/prefs";
import { createInitialState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";
import { expect, ready, saved, seedPlanner, test } from "./helpers";

const demo = () => createInitialState(toKey(new Date()));

async function start(page: Page, state: PlannerState, path = "/") {
  await seedPlanner(page, state);
  await page.goto(path);
  await ready(page);
  await expect(page.locator(".dl:not([data-settling])")).toBeVisible();
}

const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;
const rail = (page: Page) => page.getByRole("navigation", { name: "Primary" });

test("a hidden page is gone from the rail, and its address leads to Today", async ({ page }) => {
  const state = setPref(demo(), "hiddenPages", ["health", "money"]);
  await start(page, state, "/#health");
  await expect(page).toHaveURL(/#today$/);
  await expect(rail(page).getByRole("button", { name: "Calendar", exact: true })).toBeVisible();
  for (const name of ["Health", "Money"]) await expect(rail(page).getByRole("button", { name, exact: true })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Primary" }).getByRole("button", { name: "Today" })).toHaveAttribute("aria-current", "page");
  // Typed later, too
  await page.evaluate(() => (location.hash = "#money"));
  await expect(page).toHaveURL(/#today$/);
  expect((await saved(page)).expenses).toEqual(state.expenses);
});

test("automatic follows the system, and a reload never paints the other theme", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await start(page, setPref(demo(), "look", "auto"));
  const app = page.locator(".dl").first();
  await expect(app).toHaveAttribute("data-theme", "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(app).toHaveAttribute("data-theme", "dark");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("dayfold_theme"))).toBe("auto");

  // Every theme the app is seen in during the next start
  await page.addInitScript(() => {
    const seen: string[] = ((window as unknown as { seen: string[] }).seen = []);
    const look = () => {
      const el = document.querySelector(".dl");
      if (el && getComputedStyle(el).visibility !== "hidden") seen.push(el.getAttribute("data-theme")!);
    };
    new MutationObserver(look).observe(document, { subtree: true, childList: true, attributes: true });
  });
  await page.reload();
  await expect(page.locator(".dl:not([data-settling])")).toBeVisible();
  const seen = await page.evaluate(() => [...new Set((window as unknown as { seen: string[] }).seen)]);
  expect(seen).toEqual(["dark"]);

  await page.emulateMedia({ colorScheme: "light" });
  await expect(app).toHaveAttribute("data-theme", "light");
});

test("the theme button writes the choice", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await start(page, setPref(demo(), "look", "auto"));
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator(".dl").first()).toHaveAttribute("data-theme", "dark");
  await expect.poll(async () => (await saved(page)).prefs?.set.look).toBe("dark");
  await page.reload();
  await expect(page.locator(".dl:not([data-settling])")).toBeVisible();
  await expect(page.locator(".dl").first()).toHaveAttribute("data-theme", "dark");
});

for (const look of ["light", "dark"] as const) {
  test(`each accent colours the filled button in ${look}`, async ({ page }) => {
    for (const id of Object.keys(ACCENTS) as AccentId[]) {
      const context = await page.context().browser()!.newContext({ baseURL: test.info().project.use.baseURL, serviceWorkers: "block" });
      const own = await context.newPage();
      await start(own, setPref(setPref(demo(), "accent", id), "look", look));
      await expect(own.getByRole("button", { name: "Quick add", exact: true })).toHaveCSS("background-color", rgb(ACCENTS[id][look].fill));
      await context.close();
    }
  });
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("a hidden page leaves the bar, and nothing floats over Settings", async ({ page }) => {
    await start(page, setPref(demo(), "hiddenPages", ["health"]));
    const bar = page.getByRole("navigation", { name: "Mobile navigation" });
    await expect(bar.getByRole("button", { name: "Health" })).toHaveCount(0);
    await expect(bar.getByRole("button", { name: "Money" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Quick add mobile" })).toBeVisible();

    await bar.getByRole("button", { name: "More" }).tap();
    await page.getByRole("dialog", { name: "More" }).getByRole("button", { name: "Settings", exact: true }).tap();
    await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Quick add mobile" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Notes", exact: true })).toBeHidden();

    await bar.getByRole("button", { name: "More" }).tap();
    await page.getByRole("dialog", { name: "More" }).getByRole("button", { name: "Day notes" }).tap();
    await expect(page.getByRole("dialog", { name: /notes/i })).toBeVisible();
  });

  test("the bar holds eight buttons of 44px or more, and More has the other pages", async ({ page }) => {
    await start(page, demo());
    const bar = page.getByRole("navigation", { name: "Mobile navigation" });
    const buttons = bar.getByRole("button");
    await expect(buttons).toHaveText(["Today", "Calendar", "Plans", "Health", "Practice", "Money", "Family", "More"]);
    for (const button of await buttons.all()) {
      const box = (await button.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(390.5);
      expect(await button.locator("span").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
    await bar.getByRole("button", { name: "More" }).tap();
    await page.getByRole("dialog", { name: "More" }).getByRole("button", { name: "Journal", exact: true }).tap();
    await expect(page).toHaveURL(/#journal$/);
    await bar.getByRole("button", { name: "More" }).tap();
    await expect(page.getByRole("dialog", { name: "More" }).getByRole("button", { name: "Journal", exact: true })).toHaveAttribute("aria-current", "page");
  });
});

test("the whole rail is inside the window, short and tall", async ({ page }) => {
  await start(page, demo());
  const last = page.getByRole("button", { name: /^Your profile\./ });
  for (const height of [651, 820, 821, 825, 860, 900]) {
    await page.setViewportSize({ width: 1440, height });
    // Inside the card, which ends above the window's edge
    const card = (await page.locator("aside > div").first().boundingBox())!;
    await expect.poll(async () => {
      const box = (await last.boundingBox())!;
      return box.y + box.height <= card.y + card.height;
    }, { message: `${height}px` }).toBe(true);
  }
});

test("the theme button leaves an untouched demo untouched", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await start(page, demo());
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect.poll(async () => (await saved(page)).theme).toBe("dark");
  await page.reload();
  await expect(page.locator(".dl:not([data-settling])")).toBeVisible();
  await expect(page.locator(".dl").first()).toHaveAttribute("data-theme", "dark");
  expect((await saved(page)).prefs?.set.look).toBeUndefined();
});

test("their picture in the rail opens Settings", async ({ page }) => {
  await start(page, demo());
  const me = page.getByRole("button", { name: /^Your profile\./ });
  await expect(me).toHaveAccessibleName(/\d+% of today's list ticked · Level \d+, \d+\/100 XP/);
  const box = (await me.boundingBox())!;
  expect([box.width, box.height]).toEqual([44, 44]);
  // By keyboard: the dev server lays its own badge over this corner
  await me.press("Enter");
  await expect(page).toHaveURL(/#settings$/);
});
