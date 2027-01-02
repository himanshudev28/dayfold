/** What the shell closed for the page packages: palette, Habit in Quick add, backup time, phone bar, first render. */
import { setPref } from "../src/lib/planner-docs";
import { createInitialState } from "../src/lib/seed";
import { addDays, toKey } from "../src/lib/dates";
import type { PlannerState } from "../src/lib/types";
import { expect, open, ready, saved, seedPlanner, test } from "./helpers";

const demo = (): PlannerState => createInitialState(toKey(new Date()));

test("the palette leaves hidden pages out and opens a found event on its day", async ({ page }) => {
  const date = addDays(toKey(new Date()), 20);
  const state = setPref(demo(), "hiddenPages", ["money"]);
  state.calendarEvents = [...state.calendarEvents, { id: "ev-x", title: "Pottery kiln visit", date, category: "Me", tone: "blue", kind: "event" }];
  await seedPlanner(page, state);
  await open(page);
  await page.keyboard.press("ControlOrMeta+k");
  const input = page.getByRole("combobox", { name: "Search and commands" });
  const results = page.getByRole("listbox", { name: "Results" });
  await expect(results.getByRole("option", { name: "Plans", exact: true })).toBeVisible();
  await expect(results.getByRole("option", { name: "Money", exact: true })).toHaveCount(0);
  await input.fill("kiln");
  await results.getByRole("group", { name: "Found" }).getByRole("option", { name: /Pottery kiln visit/ }).click();
  const day = page.getByRole("dialog").filter({ hasText: "Pottery kiln visit" });
  await expect(day).toBeVisible();
  await expect(page).toHaveURL(/#calendar$/);
});

test("a found event picked on the open Calendar leaves the focus in the day's drawer", async ({ page }) => {
  const date = addDays(toKey(new Date()), 20);
  const state = demo();
  state.calendarEvents = [...state.calendarEvents, { id: "ev-x", title: "Pottery kiln visit", date, category: "Me", tone: "blue", kind: "event" }];
  await seedPlanner(page, state);
  await open(page);
  await page.goto("/#calendar");
  await page.reload(); // nothing holds the focus, as on a direct visit
  await ready(page);
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox", { name: "Search and commands" }).fill("kiln");
  await page.getByRole("group", { name: "Found" }).getByRole("option", { name: /Pottery kiln visit/ }).click();
  // The palette is still fading out while the day opens, and it holds the same words
  await expect(page.getByRole("combobox", { name: "Search and commands" })).toHaveCount(0);
  const day = page.getByRole("dialog").filter({ hasText: "Pottery kiln visit" });
  await expect(day).toBeVisible();
  await expect.poll(() => day.evaluate((el) => el.contains(document.activeElement))).toBe(true);
});

test("a hidden Calendar's events are not found", async ({ page }) => {
  const state = setPref(demo(), "hiddenPages", ["calendar"]);
  state.calendarEvents = [...state.calendarEvents, { id: "ev-x", title: "Pottery kiln visit", date: addDays(toKey(new Date()), 20), category: "Me", tone: "blue", kind: "event" }];
  await seedPlanner(page, state);
  await open(page);
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox", { name: "Search and commands" }).fill("kiln");
  await expect(page.getByRole("option", { name: /^Add/ })).toBeVisible();
  await expect(page.getByRole("group", { name: "Found" })).toHaveCount(0);
});

test("Quick add's Habit type makes a habit, and Undo takes it away", async ({ page }) => {
  await open(page);
  const names = async () => ((await saved(page)) as PlannerState).habits.map((h) => h.name);
  const tasks = ((await saved(page)) as PlannerState).tasks.length;
  await page.getByRole("button", { name: "Quick add", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Quick add" });
  await dialog.getByRole("button", { name: "Habit", exact: true }).click();
  await dialog.getByLabel("What to add").fill("Stretch before bed");
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("status")).toContainText("Stretch before bed is on your habits.");
  await expect.poll(names).toContain("Stretch before bed");
  expect(((await saved(page)) as PlannerState).tasks).toHaveLength(tasks);
  // By keyboard: the button is inside the window, where Tab can reach it
  const undo = dialog.getByRole("button", { name: "Undo", exact: true });
  for (let i = 0; i < 40 && !(await undo.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("Tab");
  await expect(undo).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(names).not.toContain("Stretch before bed");
  await expect(dialog.getByRole("status")).not.toContainText("Stretch before bed");
});

test("downloading from the account window records the backup time", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Account and sign in" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download my data" }).click();
  await download;
  const key = await page.evaluate(() => window.localStorage.getItem("dayfold_last_backup:guest"));
  expect(key).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

test("a first load and a reload draw the same page the server sent", async ({ page }) => {
  await open(page); // the fixture fails on any console error, a hydration mismatch among them
  await page.reload();
  await ready(page);
  await expect(page.locator(".dl:not([data-settling])")).toBeVisible();
});

test("the drawer renames a planned block's task when the title is left, and ticks the task", async ({ page }) => {
  const state = demo();
  const task = state.tasks.find((t) => !t.done)!;
  state.blocks = [
    ...state.blocks,
    { id: `plan-${task.id}`, title: task.title, subtitle: "", startMin: 23 * 60, durationMin: 30, category: "Work", tone: "blue" },
  ];
  await seedPlanner(page, state);
  await open(page);
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox", { name: "Search and commands" }).fill(task.title);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: new RegExp(task.title) }).filter({ hasText: "23:00" }).first().click();
  const drawer = page.getByRole("dialog", { name: task.title });
  const title = drawer.getByLabel("Title");
  await title.fill("Renamed from the drawer");
  await title.blur();
  const mine = async () => ((await saved(page)) as PlannerState).tasks.find((t) => t.id === task.id)!;
  await expect.poll(async () => (await mine()).title).toBe("Renamed from the drawer");
  await page.getByRole("dialog").getByRole("button", { name: "Mark done" }).click();
  await expect.poll(async () => (await mine()).done).toBe(true);
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("every button of the bar is on screen and 44px, and More holds the other pages", async ({ page }) => {
    await open(page);
    const bar = page.getByRole("navigation", { name: "Mobile navigation" });
    const buttons = bar.getByRole("button");
    await expect(buttons).toHaveCount(8);
    for (const button of await buttons.all()) {
      const box = (await button.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390.5);
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    await bar.getByRole("button", { name: "More" }).tap();
    const sheet = page.getByRole("dialog", { name: "More" });
    const labels = await sheet.getByRole("button").allInnerTexts();
    const at = (label: string) => labels.findIndex((l) => l.trim() === label);
    expect(at("Library")).toBeGreaterThanOrEqual(0);
    expect(at("Journal")).toBeGreaterThan(at("Library"));
    expect(at("Settings")).toBeGreaterThan(at("Journal"));
    // The sheet slides up: measured once it has stopped
    await page.waitForTimeout(700);
    for (const button of await sheet.getByRole("button").all()) {
      const box = (await button.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(844.5);
    }
  });
});
