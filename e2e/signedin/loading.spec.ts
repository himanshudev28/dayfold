/** Signed in, with no saved copy of the account: nothing of this device's own planner may show or change. */
import { createInitialState } from "../../src/lib/seed";
import { toKey } from "../../src/lib/dates";
import { expect, seedPlanner, settle, STORAGE_KEY, test } from "../helpers";
import { loaded } from "../signedin-helpers";
import type { Page } from "@playwright/test";

const TASK = "Guest only task";

function guest() {
  const state = createInitialState(toKey(new Date()));
  state.tasks = [{ id: "g1", title: TASK, category: "Me", duration: "30m", done: false, starred: true }];
  state.notes = [{ id: "gn", time: "09:00", text: "Guest only note" }];
  return state;
}

async function openHeld(page: Page, path = "/") {
  await seedPlanner(page, guest());
  await page.addInitScript(() => window.localStorage.setItem("dayfold_signed_in", "1"));
  await page.goto(path);
  await loaded(page);
  // The test build cannot reach Firebase, which is the offline case with no saved copy
  await expect(page.getByRole("button", { name: "Use this device's planner for now" })).toBeVisible();
}

const stored = (page: Page) => page.evaluate((key) => window.localStorage.getItem(key), STORAGE_KEY);

test("shows nothing of the planner behind it and takes no input", async ({ page }) => {
  await openHeld(page);
  await expect(page.getByRole("heading", { name: "Your planner is not here yet" })).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/Guest only|Monsoon Clockmaker|Day notes|Coming up/);
  await expect(page.getByRole("button", { name: "Quick add", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Search and commands" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Notes", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Level / })).toHaveCount(0);

  await settle(page);
  const before = await stored(page);
  for (const key of ["n", "Control+k", "Meta+k", "n"]) await page.keyboard.press(key);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const rail = page.getByRole("navigation", { name: "Primary" });
  await rail.getByRole("button", { name: "Money", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your planner is not here yet" })).toBeVisible();
  await expect(page.locator("main")).not.toContainText("₹");
  await settle(page);
  expect(await stored(page)).toBe(before);
});

test("keeps Settings and the account reachable", async ({ page }) => {
  await openHeld(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Account and sign in" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("shows this device's planner when asked, without signing out", async ({ page }) => {
  await openHeld(page);
  await page.getByRole("button", { name: "Use this device's planner for now" }).click();
  await expect(page.locator("main").getByText(TASK).first()).toBeVisible();
  await expect(page.locator("main")).toContainText("Changes made now stay on this device.");
  await expect(page.getByRole("button", { name: "Quick add", exact: true })).toBeEnabled();
  await page.keyboard.press("n");
  await expect(page.getByRole("dialog", { name: "Quick add" })).toBeVisible();
  expect(await page.evaluate(() => window.localStorage.getItem("dayfold_signed_in"))).toBe("1");
});

test("the demo never shows while the page starts", async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem("dayfold_signed_in", "1");
    const seen: string[] = ((window as unknown as { seen: string[] }).seen = []);
    const look = () => {
      const app = document.querySelector<HTMLElement>(".dl");
      if (app && getComputedStyle(app).visibility === "visible") seen.push(app.innerText);
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.goto("/");
  await loaded(page);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.join("\n")).not.toMatch(/Monsoon Clockmaker|Coming up|Top three/i);
});
