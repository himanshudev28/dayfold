import type { Page } from "@playwright/test";
import { toKey } from "../src/lib/dates";
import { createInitialState } from "../src/lib/seed";
import { expect, ready, seedPlanner, test } from "./helpers";

/* The scenery banners on Plans, Family, Money and Journal: one h1, a control that works by keyboard, no sideways scroll. */

const PAGES = [
  { hash: "plans", title: "Your year, step by step" },
  { hash: "family", title: "Home, together." },
  { hash: "money", title: "Every coin, calmly counted." },
  { hash: "journal", title: "Notes to future you" },
] as const;

const banner = (page: Page) => page.locator("header.dl-scene");

async function useControl(page: Page, hash: (typeof PAGES)[number]["hash"]) {
  const inBanner = banner(page);
  const press = async (name: string, role: "button" | "tab" = "button") => {
    const control = inBanner.getByRole(role, { name, exact: true });
    await control.focus();
    await expect(control).toBeFocused();
    await page.keyboard.press("Enter");
    return control;
  };
  if (hash === "plans") {
    const trips = await press("Trips", "tab");
    await expect(trips).toHaveAttribute("aria-selected", "true");
    await press("Weekly review");
    await expect(page.getByRole("dialog", { name: "Weekly review" })).toBeVisible();
  } else if (hash === "family") {
    await press("Add member");
    await expect(page.getByRole("dialog")).toBeVisible();
  } else if (hash === "money") {
    await press("Add expense");
    await expect(page.getByLabel("Amount", { exact: true })).toBeFocused();
    const savings = await press("Edit savings");
    const drawer = page.getByRole("dialog", { name: "Savings jars" });
    await expect(drawer).toBeVisible();
    // Close is a circle, not one of the rows' rounded squares
    const close = drawer.getByRole("button", { name: "Close", exact: true });
    expect(await close.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius) >= el.clientWidth / 2)).toBe(true);
    // A deleted jar can be brought back without leaving the drawer
    const jars = drawer.getByRole("listitem");
    const count = await jars.count();
    await drawer.getByRole("button", { name: /^Delete / }).first().press("Enter");
    await expect(jars).toHaveCount(count - 1);
    await drawer.getByRole("button", { name: "Undo" }).press("Enter");
    await expect(jars).toHaveCount(count);
    // The Undo button goes with its notice; the focus stays inside the drawer
    await expect(drawer.getByRole("button", { name: "Add a savings jar" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(savings).toBeFocused();
    await press("Edit bills");
    await expect(page.getByRole("dialog", { name: "Bills & subscriptions" })).toBeVisible();
  } else {
    await press("New entry");
    await expect(page.getByLabel("Entry title")).toBeFocused();
  }
}

for (const width of [1440, 390]) {
  for (const theme of ["light", "dark"] as const) {
    for (const { hash, title } of PAGES) {
      test(`${hash} banner, ${theme}, ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await seedPlanner(page, { ...createInitialState(toKey(new Date())), theme });
        await page.goto(`/#${hash}`);
        await ready(page);
        // The server draws Today first; the page asked for follows once the app is running
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(title, { timeout: 60_000 });
        await expect(page.locator(".dl")).toHaveAttribute("data-theme", theme);
        expect(Math.round((await banner(page).boundingBox())!.height)).toBeGreaterThanOrEqual(width === 390 ? 200 : 220);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
        await useControl(page, hash);
      });
    }
  }
}
