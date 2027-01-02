import type { Page } from "@playwright/test";
import { toKey } from "../src/lib/dates";
import { createEmptyState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";
import { expect, open, saved, seedPlanner, test } from "./helpers";

const SHOTS = process.env.SHOTS;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};
/** 13:56 today, four minutes before the planned block. */
const NOW = new Date();
NOW.setHours(13, 56, 0, 0);

function planner(theme: "light" | "dark" = "light"): PlannerState {
  return {
    ...createEmptyState(toKey(NOW)),
    theme,
    tasks: [
      { id: "t1", title: "Draft the quarterly note", category: "Work", duration: "30m", done: false, starred: false },
    ],
    blocks: [
      // The title it was planned with, and a tick an older window put on it: neither is shown
      { id: "plan-t1", title: "Old words", startMin: 14 * 60, durationMin: 30, subtitle: "", tone: "blue", category: "Work", done: true },
    ],
  };
}

/** The seeded planner is in storage before the app runs: wait for it to be drawn, or a key is missed. */
const drawn = (page: Page) => expect(page.locator(".dl:not([data-settling])")).toBeVisible();

async function start(page: Page, theme?: "light" | "dark") {
  await page.clock.install({ time: NOW });
  await seedPlanner(page, planner(theme));
  await open(page);
  await drawn(page);
}

const upNext = (page: Page) => page.getByRole("button", { name: /14:00–14:30/ });
const drawer = (page: Page, name: string) => page.getByRole("dialog", { name });
const reminder = (page: Page) => page.getByRole("group", { name: "Block reminder" });

test("the palette finds the planner's own items and opens their page", async ({ page }) => {
  await start(page);
  await page.goto("/#money");
  await expect(page.getByRole("button", { name: "Search and commands" })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+k");
  const input = page.getByRole("combobox", { name: "Search and commands" });
  await input.fill("quarterly");
  const found = page.getByRole("group", { name: "Found" });
  // The task and its planned block are one result
  await expect(found.getByRole("option")).toHaveCount(1);
  await expect(found.getByRole("option")).toContainText("Draft the quarterly note");
  await expect(found.getByRole("option")).toContainText("Today");
  await shot(page, "palette-light");
  // Enter adds what is typed; the item found is below it
  await expect(page.getByRole("option", { selected: true })).toContainText("Add “quarterly”");
  await input.press("End");
  await input.press("Enter");
  await expect(page.getByRole("dialog", { name: "Search and commands" })).toHaveCount(0);
  await expect(page).toHaveURL(/#today$|\/$/);
});

test("Enter on the words of an old task adds them again", async ({ page }) => {
  await page.clock.install({ time: NOW });
  const seeded = planner();
  const yesterday = new Date(NOW.getTime() - 24 * 60 * 60_000);
  seeded.days = {
    [toKey(yesterday)]: {
      ...seeded.days[toKey(yesterday)],
      tasks: [{ id: "old", title: "Buy milk", category: "Home", duration: "15m", done: true, starred: false }],
      blocks: [],
    },
  } as PlannerState["days"];
  await seedPlanner(page, seeded);
  await open(page);
  await drawn(page);
  await page.keyboard.press("ControlOrMeta+k");
  const input = page.getByRole("combobox", { name: "Search and commands" });
  await input.fill("buy milk");
  await expect(page.getByRole("group", { name: "Found" }).getByRole("option")).toContainText("Yesterday");
  await input.press("Enter");
  await expect.poll(async () => ((await saved(page)).tasks as { title: string }[]).map((t) => t.title.toLowerCase())).toContain("buy milk");
});

test("the drawer on a planned block ticks and renames the task, and Delete can be undone", async ({ page }) => {
  await start(page);
  await expect(upNext(page)).toContainText("Draft the quarterly note");
  await upNext(page).click();
  let panel = drawer(page, "Draft the quarterly note");
  await shot(page, "drawer-light");

  const title = panel.getByLabel("Title");
  await title.fill("Send the quarterly note ");
  await title.press("Enter");
  panel = drawer(page, "Send the quarterly note");
  await expect.poll(async () => (await saved(page)).tasks[0].title).toBe("Send the quarterly note");
  expect((await saved(page)).blocks[0].title).toBe("Send the quarterly note");

  // Any time of day: well past the old 22:00 limit, up to an end at midnight
  const later = panel.getByRole("button", { name: "start 15 minutes later" });
  for (let i = 0; i < 40; i++) await later.click();
  await expect(panel).toContainText("23:30–24:00");

  await panel.getByRole("button", { name: "Mark done" }).click();
  await expect(panel.getByRole("button", { name: "Mark not done" })).toBeVisible();
  await expect.poll(async () => (await saved(page)).tasks[0].done).toBe(true);

  await panel.getByRole("button", { name: "Delete block" }).click();
  await expect.poll(async () => (await saved(page)).blocks.length).toBe(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(async () => (await saved(page)).blocks.length).toBe(1);
  expect((await saved(page)).blocks[0]).toMatchObject({ id: "plan-t1", startMin: 23 * 60 + 30 });
  expect((await saved(page)).tasks).toHaveLength(1);
});

test("a new time block may be late in the evening, but not run past midnight", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: "Add a time block" }).first().click();
  const form = page.getByRole("dialog", { name: /time block/i });
  await form.getByLabel("Title").or(form.locator("[data-autofocus]")).first().fill("Late call");
  await form.getByLabel("Starts").fill("23:30");
  await form.getByLabel("Length").selectOption("60");
  await form.getByRole("button", { name: /^(Add|Save)/ }).click();
  await expect(form).toContainText("past midnight");
  await form.getByLabel("Starts").fill("23:00");
  await form.getByRole("button", { name: /^(Add|Save)/ }).click();
  await expect.poll(async () => (await saved(page)).blocks.length).toBe(2);
});

/** The app's clock at this many minutes after NOW; its timers and animations stay real. */
const later = (page: Page, minutes: number) => page.clock.setFixedTime(new Date(NOW.getTime() + minutes * 60_000));

test("a planned block about to start gets one card, which snoozes and starts", async ({ page }) => {
  await later(page, 0);
  await seedPlanner(page, planner());
  await open(page);
  await drawn(page);
  await expect(reminder(page)).toContainText("Draft the quarterly note");
  await expect(reminder(page)).toContainText("At 14:00");
  await shot(page, "card-light");
  await clearOfHeader(page);
  const snooze = reminder(page).getByRole("button", { name: "Snooze 10 min" });
  await snooze.focus();
  await page.keyboard.press("Enter");
  await expect(reminder(page)).toHaveCount(0);
  // Snoozed at 13:56, so nothing at 14:05 (the card reads the clock every 5 s) and back at 14:06
  await later(page, 9);
  await page.waitForTimeout(5500);
  await expect(reminder(page)).toHaveCount(0);
  await later(page, 10);
  await expect(reminder(page)).toHaveCount(1, { timeout: 8000 });
  await reminder(page).getByRole("button", { name: "Start", exact: true }).click();
  await expect(drawer(page, "Draft the quarterly note")).toBeVisible();
  await expect(reminder(page)).toHaveCount(0);
});

/** No header control is under the card. */
async function clearOfHeader(page: Page) {
  const card = (await reminder(page).boundingBox())!;
  for (const name of ["Settings", /weather/i, "Collapse Day notes"]) {
    for (const control of await page.getByRole("button", { name }).all()) {
      const box = await control.boundingBox();
      // The rail and the bottom bar also hold a Settings or More button, well below or beside
      if (!box || box.y > 200 || box.x < 100) continue;
      expect(box.y + box.height <= card.y || box.x + box.width <= card.x || box.x >= card.x + card.width).toBe(true);
    }
  }
}

for (const look of [
  { name: "wide", theme: "light" as const, width: 1440, height: 900 },
  { name: "mid-dark", theme: "dark" as const, width: 1024, height: 768 },
  { name: "phone", theme: "light" as const, width: 390, height: 844 },
  { name: "phone-dark", theme: "dark" as const, width: 390, height: 844 },
]) {
  test(`the reminder card can be dismissed and covers no header control (${look.name})`, async ({ page }) => {
    await page.setViewportSize({ width: look.width, height: look.height });
    await later(page, 0);
    await seedPlanner(page, planner(look.theme));
    await open(page);
    await drawn(page);
    await expect(reminder(page)).toBeVisible();
    await page.waitForTimeout(600);
    await shot(page, `card-${look.name}`);
    await clearOfHeader(page);
    await reminder(page).getByRole("button", { name: "Dismiss reminder" }).click();
    await expect(reminder(page)).toHaveCount(0);
    await later(page, 2);
    await page.waitForTimeout(5500);
    await expect(reminder(page)).toHaveCount(0);
  });
}

for (const look of [
  { name: "light", theme: "light" as const, width: 1440, height: 900 },
  { name: "dark", theme: "dark" as const, width: 1440, height: 900 },
  { name: "short", theme: "light" as const, width: 1280, height: 640 },
  { name: "phone", theme: "light" as const, width: 390, height: 844 },
  { name: "phone-dark", theme: "dark" as const, width: 390, height: 844 },
]) {
  test(`Close the day falls into night (${look.name})`, async ({ page }) => {
    await page.setViewportSize({ width: look.width, height: look.height });
    await start(page, look.theme);
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("option", { name: "Close the day review" }).click();
    const dialog = page.getByRole("dialog", { name: "Close the day" });
    await dialog.getByRole("button", { name: /Skip/ }).click();
    await expect(dialog.locator("[data-night-scene]")).toBeVisible();
    // The planned block counts by its task, not by the old tick on the block
    await expect(dialog.getByText("Blocks done").locator("..")).toContainText("0/1");
    await page.clock.fastForward(3000);
    await page.waitForTimeout(1500);
    await shot(page, `night-${look.name}`);
    await dialog.getByRole("button", { name: "Good night" }).scrollIntoViewIfNeeded();
    await expect(dialog.getByRole("button", { name: "Good night" })).toBeInViewport();
  });
}
