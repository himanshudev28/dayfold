/* The choices on the Settings page: each is made by keyboard, and found again after a reload. */
import type { Locator, Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { expect, ready, saved, seedPlanner, settle, test } from "./helpers";
import { toKey } from "../src/lib/dates";
import { createInitialState } from "../src/lib/seed";

const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const toggle = (page: Page, name: string) => page.getByRole("switch", { name, exact: true });
const radio = (page: Page, group: string, name: string) =>
  page.getByRole("group", { name: group, exact: true }).getByRole("radio", { name, exact: true });
const prefs = async (page: Page) => (await saved(page))?.prefs?.set ?? {};
const rail = (page: Page) => page.getByRole("navigation", { name: "Primary" });

/** A small picture, made here so that no file has to be kept. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAIAAADwyuo0AAAAEElEQVR4nGNQmJAARwzIHABsmgiBFg58vwAAAABJRU5ErkJggg==",
  "base64",
);

async function press(page: Page, target: Locator, key = "Space") {
  await target.focus();
  await page.keyboard.press(key);
}

/** Radios by keyboard: Tab to the chosen one, arrows to the wanted one. */
async function choose(page: Page, group: string, name: string) {
  const radios = page.getByRole("group", { name: group, exact: true }).getByRole("radio");
  await page.getByRole("group", { name: group, exact: true }).locator("input:checked").focus();
  const count = await radios.count();
  for (let i = 0; i < count; i++) {
    if (await radio(page, group, name).isChecked()) break;
    const at = await radios.evaluateAll((all) => (all as Element[]).indexOf(document.activeElement!));
    await page.keyboard.press("ArrowRight");
    await expect(radios.nth((at + 1) % count)).toBeChecked();
  }
  await expect(radio(page, group, name)).toBeFocused();
}

/** The controls show their defaults until the saved planner is there, which a busy machine takes a while over. */
async function loaded(page: Page) {
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible({ timeout: 30_000 });
  await ready(page);
  await expect(page.locator(".dl:not([data-settling])")).toBeVisible({ timeout: 30_000 });
}

async function openSettings(page: Page) {
  await page.goto("/#settings");
  await loaded(page);
}

async function reload(page: Page) {
  await settle(page);
  await page.reload();
  await loaded(page);
}

test("name and photo", async ({ page }) => {
  await openSettings(page);
  const name = region(page, "You").getByLabel("Name");
  await name.fill("Asha Rao");
  await name.press("Enter");
  await region(page, "You").getByTestId("settings-photo-file").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: PNG });
  await expect(region(page, "You").getByRole("img", { name: "Your photo" })).toHaveAttribute("src", /^data:image\/jpeg/);
  await reload(page);
  await expect(name).toHaveValue("Asha Rao");
  await expect(region(page, "You").getByRole("img", { name: "Your photo" })).toHaveAttribute("src", /^data:image\/jpeg/);
  expect((await prefs(page)).name).toBe("Asha Rao");

  await press(page, region(page, "You").getByRole("button", { name: "Remove photo" }), "Enter");
  await expect(region(page, "You").getByRole("img", { name: "Your photo" })).toHaveCount(0);
  await name.fill("");
  await name.press("Tab");
  await reload(page);
  expect(await prefs(page)).toMatchObject({ photo: "" });
  expect((await prefs(page)).name).toBeUndefined();
});

test("a field nobody typed in does not write an old name back over a newer one", async ({ page, context }) => {
  await openSettings(page);
  const name = region(page, "You").getByLabel("Name");
  await name.fill("First");
  await name.press("Enter");
  await settle(page);
  const other = await context.newPage();
  await openSettings(other);
  await name.focus();
  const theirs = region(other, "You").getByLabel("Name");
  await theirs.fill("Second");
  await theirs.press("Enter");
  await expect.poll(async () => (await prefs(page)).name).toBe("Second");
  await page.bringToFront();
  await expect(name).toHaveValue("Second", { timeout: 15_000 });
  await name.press("Tab");
  await settle(page);
  expect((await prefs(page)).name).toBe("Second");
  await other.close();
});

test("clearing the name fills the field with the usual one again", async ({ page }) => {
  // Renamed on the Family page, so that name is the usual one: clearing changes nothing shown
  const state = createInitialState(toKey(new Date()));
  state.family = state.family!.map((m) => (m.id === "maya" ? { ...m, name: "Priya", edited: true } : m));
  await seedPlanner(page, state);
  await openSettings(page);
  const name = region(page, "You").getByLabel("Name");
  await expect(name).toHaveValue("Priya");
  await name.fill("");
  await name.press("Enter");
  await expect(name).toHaveValue("Priya");
  await name.fill("");
  await name.press("Tab");
  await expect(name).toHaveValue("Priya");
  await settle(page);
  expect((await prefs(page)).name).toBeUndefined();
});

test("a typed name is kept when the page changes without leaving the field", async ({ page }) => {
  await openSettings(page);
  await region(page, "You").getByLabel("Name").fill("Nisha");
  await page.evaluate(() => {
    window.location.hash = "#today";
  });
  await expect(region(page, "You")).toHaveCount(0);
  await expect.poll(async () => (await prefs(page)).name).toBe("Nisha");
});

test("theme and accent", async ({ page }) => {
  await openSettings(page);
  await choose(page, "Theme", "Dark");
  await expect(page.locator("body")).toHaveAttribute("data-theme", "dark");
  await choose(page, "Accent colour", "Teal");
  await reload(page);
  await expect(radio(page, "Theme", "Dark")).toBeChecked();
  await expect(radio(page, "Accent colour", "Teal")).toBeChecked();
  await expect(page.locator(".dl").first()).toHaveAttribute("data-theme", "dark");
  expect(await prefs(page)).toMatchObject({ look: "dark", accent: "teal" });

  await page.emulateMedia({ colorScheme: "light" });
  await choose(page, "Theme", "Automatic");
  await expect(page.locator("body")).toHaveAttribute("data-theme", "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("body")).toHaveAttribute("data-theme", "dark");
  await reload(page);
  await expect(radio(page, "Theme", "Automatic")).toBeChecked();
});

test("choosing the theme already showing is still a choice", async ({ page }) => {
  await openSettings(page);
  await radio(page, "Theme", "Light").click();
  await expect.poll(() => prefs(page), { timeout: 15_000 }).toMatchObject({ look: "light" });
});

test("pages", async ({ page }) => {
  await openSettings(page);
  await expect(toggle(page, "Show the Today page")).toBeDisabled();
  await expect(toggle(page, "Show the Settings page")).toBeDisabled();
  await press(page, toggle(page, "Show the Health page"));
  await expect(rail(page).getByRole("button", { name: "Health", exact: true })).toHaveCount(0);
  await expect(toggle(page, "Show the Water tile")).toBeDisabled();
  await reload(page);
  await expect(toggle(page, "Show the Health page")).not.toBeChecked();
  await expect(rail(page).getByRole("button", { name: "Health", exact: true })).toHaveCount(0);
});

test("Today's cards and tiles", async ({ page }) => {
  await openSettings(page);
  await press(page, toggle(page, "Show How are you today? on Today"));
  await press(page, toggle(page, "Show the Steps tile"), "Enter");
  await reload(page);
  await expect(toggle(page, "Show How are you today? on Today")).not.toBeChecked();
  await expect(toggle(page, "Show the Steps tile")).not.toBeChecked();
  await expect(toggle(page, "Show the Water tile")).toBeChecked();
});

test("planning hours and the first day of the week", async ({ page }) => {
  await openSettings(page);
  const hours = page.getByRole("group", { name: "Planning hours", exact: true });
  const from = hours.getByLabel("From");
  const to = hours.getByLabel("To");
  await expect(from).toHaveValue("540");
  await expect(to).toHaveValue("1260");
  await from.focus();
  await page.keyboard.type("22:00");
  await expect(from).toHaveValue("1320");
  await expect(to).toHaveValue("1440");
  await choose(page, "First day of the week", "Saturday");
  await reload(page);
  await expect(from).toHaveValue("1320");
  await expect(to).toHaveValue("1440");
  await expect(radio(page, "First day of the week", "Saturday")).toBeChecked();
});

test("reminder timing, the sample and sounds", async ({ page }) => {
  await openSettings(page);
  await choose(page, "Remind me before a block starts", "90 minutes");
  await press(page, page.getByRole("button", { name: "Try it" }), "Enter");
  await expect(page.getByText("Deep work in 1h 30m", { exact: true })).toBeVisible();
  await press(page, toggle(page, "Sounds"));
  await reload(page);
  await expect(radio(page, "Remind me before a block starts", "90 minutes")).toBeChecked();
  await expect(toggle(page, "Sounds")).not.toBeChecked();
});

test("download, the last backup line and restore", async ({ page }) => {
  await openSettings(page);
  await expect(page.getByTestId("last-backup")).toContainText("No backup saved on this device yet");
  const download = page.waitForEvent("download");
  await press(page, page.getByRole("button", { name: "Download my data" }), "Enter");
  const file = await (await download).path();
  await expect(page.getByTestId("last-backup")).toContainText("Last backup saved on");
  await reload(page);
  await expect(page.getByTestId("last-backup")).toContainText("Last backup saved on");

  // Added after the backup, so restoring has to take it away again
  await page.goto("/#today");
  const add = page.getByPlaceholder("Add a task and press Enter…");
  await add.fill("Only after the backup");
  await add.press("Enter");
  const added = async () => JSON.stringify(await saved(page)).includes("Only after the backup");
  await expect.poll(added).toBe(true);
  await openSettings(page);
  const pick = () =>
    page.getByTestId("settings-restore-file").setInputFiles({ name: "old.json", mimeType: "application/json", buffer: readFileSync(file) });
  await pick();
  const ask = page.getByRole("group", { name: "Restore from this file?" });
  await expect(ask.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(ask).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Restore from file" })).toBeFocused();
  await pick();
  await press(page, ask.getByRole("button", { name: "Restore", exact: true }), "Enter");
  await expect(page.getByText("Your planner was restored from the file.")).toBeVisible();
  await expect.poll(added).toBe(false);

  await page.getByTestId("settings-restore-file").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from("{nope") });
  await press(page, ask.getByRole("button", { name: "Restore", exact: true }), "Enter");
  await expect(region(page, "Your data").getByRole("alert")).toBeVisible();
});

test("every control shows where the keyboard is", async ({ page }) => {
  await openSettings(page);
  await region(page, "You").getByLabel("Name").focus();
  const bare: string[] = [];
  // From the name to the last download button
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Tab");
    const { name, ring } = await page.evaluate(() => {
      const at = document.activeElement as HTMLElement;
      // A radio is see-through: its label carries the ring
      const drawn = at.matches("[type=radio]") ? at.parentElement! : at;
      return {
        name: at.getAttribute("aria-label") ?? drawn.textContent!.trim().slice(0, 30),
        ring: getComputedStyle(drawn).outlineStyle !== "none",
      };
    });
    if (!ring) bare.push(name);
    if (name === "Restore from file") return expect(bare).toEqual([]);
  }
  throw new Error("the last control was never reached");
});

for (const theme of ["light", "dark"] as const) {
  test(`on a phone, ${theme}: nothing sideways, and everything big enough`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openSettings(page);
    if (theme === "dark") await press(page, radio(page, "Theme", "Dark"));
    await expect(page.locator(".dl").first()).toHaveAttribute("data-theme", theme);
    const extra = await page.evaluate(() =>
      [document.documentElement, document.querySelector("main")!].map((el) => el.scrollWidth - el.clientWidth),
    );
    expect(extra).toEqual([0, 0]);
    const small = await page.getByRole("main").evaluate((main) =>
      [...main.querySelectorAll<HTMLElement>("button, select, input[type=radio], input:not([type])")]
        .filter((el) => el.offsetParent !== null)
        // offset sizes: the entrance may still be scaling the page. A radio covers its label inside the border
        .map((el) => {
          const box = el.getBoundingClientRect();
          const sized = el.matches("[type=radio]") ? el.parentElement! : el;
          const name = el.getAttribute("aria-label") ?? el.textContent ?? el.id;
          return { name, w: sized.offsetWidth, h: sized.offsetHeight, off: box.right > 391 || box.left < -1 };
        })
        .filter((b) => b.h < 44 || b.w < 40 || b.off)
        .map((b) => `${b.name} ${b.w}x${b.h}`),
    );
    expect(small).toEqual([]);
  });
}
