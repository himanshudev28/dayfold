import type { Page } from "@playwright/test";
import { expect, open, test } from "./helpers";

const pill = (page: Page) => page.getByRole("button", { name: /^Time of day and weather/ });
const item = (page: Page, name: string) => page.getByRole("menuitemradio", { name, exact: true });

async function pick(page: Page, name: string) {
  await pill(page).click();
  await item(page, name).click();
}

async function expectPicked(page: Page, name: string) {
  await pill(page).click();
  await expect(item(page, name)).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
}

test("the scene follows the clock, and a picked one is only a preview", async ({ page }) => {
  await page.clock.install({ time: new Date(2027, 2, 10, 20, 0) });
  await open(page);
  await expectPicked(page, "Auto");

  await pick(page, "Dawn");
  await expectPicked(page, "Dawn");

  await page.clock.fastForward("31:00"); // 20:31
  await expectPicked(page, "Auto");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Good night.");
});

test("the greeting follows the clock through the day", async ({ page }) => {
  await page.clock.install({ time: new Date(2027, 2, 10, 1, 3) });
  await open(page);
  const greeting = page.getByRole("heading", { level: 1 });
  await expect(greeting).toHaveText("Good night.");
  for (const [forward, text] of [
    ["04:27:00", "Good morning."], // 05:30
    ["06:30:00", "Good afternoon."], // 12:00
    ["05:00:00", "Good evening."], // 17:00
    ["03:30:00", "Good night."], // 20:30
  ]) {
    await page.clock.fastForward(forward);
    await expect(greeting).toHaveText(text);
  }
});

test("each picked time has its own greeting", async ({ page }) => {
  await page.clock.install({ time: new Date(2027, 2, 10, 1, 3) });
  await open(page);
  for (const [scene, text] of [
    ["Dawn", "Good morning."],
    ["Day", "Good afternoon."],
    ["Dusk", "Good evening."],
    ["Night (now)", "Good night."],
  ]) {
    await pick(page, scene);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(text);
  }
});

test("the menu works by keyboard, changes nothing on opening, and closes from outside", async ({ page }) => {
  await page.clock.install({ time: new Date(2027, 2, 10, 20, 0) });
  await open(page);
  const heading = page.getByRole("heading", { level: 1 });
  await pill(page).focus();
  await page.keyboard.press("Enter");
  await expect(item(page, "Auto")).toBeFocused();
  await expect(heading).toHaveText("Good evening.");
  await page.keyboard.press("ArrowRight");
  await expect(item(page, "Dawn")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(pill(page)).toBeFocused();

  await pick(page, "Rain");
  await expect(pill(page)).toHaveAccessibleName(/rain$/);

  await pill(page).click();
  await page.getByText("Wednesday 10 March").click();
  await expect(page.getByRole("menu")).toHaveCount(0);
});

test("at night the moon is full", async ({ page }) => {
  await page.clock.install({ time: new Date(2027, 2, 10, 23, 0) });
  await open(page);
  await expect(page.getByTestId("full-moon")).toHaveCount(1);
});
