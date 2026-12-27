import type { Page } from "@playwright/test";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import { expect, goTo, open, saved, seedPlanner, settle, test } from "./helpers";

const now = new Date();
const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
const form = (page: Page) => page.getByRole("dialog");
const add = (page: Page, name: string | RegExp) => form(page).getByRole("button", { name }).click();

test("a fresh planner: my own bill, jar and birthday, changed, deleted and brought back", async ({ page }) => {
  await seedPlanner(page, createEmptyState(today));
  await open(page);
  await goTo(page, "Money");

  await page.getByRole("button", { name: "Add bill" }).click();
  await expect(form(page).getByLabel("Name")).toBeFocused();
  await add(page, "Add bill");
  await expect(form(page).getByRole("alert")).toHaveText("Give it a name first.");
  await form(page).getByLabel("Name").fill("Broadband");
  await form(page).getByLabel("Amount a month").fill("lots");
  await add(page, "Add bill");
  await expect(form(page).getByRole("alert")).toContainText("Write the amount as a number");
  await form(page).getByLabel("Amount a month").fill("1,199");
  await form(page).getByLabel("This is a subscription").check();
  await page.keyboard.press("Enter");
  await expect(form(page)).toHaveCount(0);
  await expect(page.getByText("₹1,199 a month · subscriptions ₹1,199")).toBeVisible();

  await page.getByRole("button", { name: "Edit: Broadband" }).click();
  await form(page).getByLabel("Amount a month").fill("999");
  await add(page, "Save");
  await expect(page.getByText("₹999 a month")).toBeVisible();
  await page.getByRole("button", { name: "Edit: Broadband" }).click();
  await add(page, "Delete bill");
  await expect(page.getByText("No bills yet.")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Edit: Broadband" })).toBeVisible();

  await page.getByRole("button", { name: "Add a savings jar" }).click();
  await form(page).getByLabel("Name").fill("Cycle");
  await form(page).getByLabel("Goal").fill("20000");
  await form(page).getByLabel("Saved so far").fill("5000");
  await add(page, "Add savings jar");
  await expect(page.getByText("₹5,000 of ₹20,000")).toBeVisible();
  await expect(page.getByText("/ month")).toHaveCount(0);

  // Money added in another tab while the form is open is kept
  await page.getByRole("button", { name: "Edit: Cycle" }).click();
  const other = await page.context().newPage();
  await other.goto("/#money");
  await other.getByRole("button", { name: "+₹100" }).click();
  await settle(other);
  await other.close();
  await form(page).getByLabel("Name").fill("New cycle");
  await add(page, "Save");
  await expect(page.getByText("₹5,100 of ₹20,000")).toBeVisible();

  await goTo(page, "Family");
  await page.getByRole("button", { name: "Add", exact: true }).first().click();
  await form(page).getByLabel("Name").fill("Asha");
  await form(page).getByLabel("Day").selectOption("31");
  await form(page).getByLabel("Month").selectOption("February");
  await add(page, "Add birthday");
  await expect(form(page).getByRole("alert")).toHaveText("February has only 29 days.");
  await form(page).getByLabel("Day").selectOption("14");
  await form(page).getByLabel("Gift ideas").fill("A book\n\nFlowers");
  await add(page, "Add birthday");
  await expect(page.getByText("Gift ideas for Asha")).toBeVisible();
  await expect(page.getByText("14 Feb", { exact: true })).toBeVisible();

  await settle(page);
  const state = await saved(page);
  expect(state.bills).toHaveLength(1);
  expect(state.savingsJars[0]).toMatchObject({ name: "New cycle", target: 20000, saved: 5100 });
  expect(state.birthdays[0].gifts).toHaveLength(2);
  await page.reload();
  await expect(page.getByRole("button", { name: "Edit: Asha's birthday" })).toBeVisible();
});

test("a time block, a task and an event can be added or changed", async ({ page }) => {
  const state = createInitialState(today);
  await seedPlanner(page, {
    ...state,
    calendarEvents: [{ id: "e1", date: today, time: "09:00", title: "Work (until 17:00)", category: "Work", tone: "blue", kind: "event" }],
  });
  await open(page);

  await page.getByRole("button", { name: "Add a time block" }).click();
  await form(page).getByLabel("Title").fill("Swim");
  await form(page).getByLabel("Starts").fill("05:00");
  await add(page, "Add time block");
  await expect(form(page).getByRole("alert")).toContainText("06:00 to 22:00");
  await form(page).getByLabel("Starts").fill("20:00");
  await form(page).getByLabel("Length").selectOption("90");
  await form(page).getByRole("button", { name: "Add time block" }).dblclick();
  await settle(page);
  expect((await saved(page)).blocks).toHaveLength(state.blocks.length + 1);
  expect((await saved(page)).blocks.at(-1)).toMatchObject({ title: "Swim", startMin: 1200, durationMin: 90 });

  const task = state.tasks.find((t) => !t.done)!;
  await page.getByRole("button", { name: `Edit: ${task.title}` }).click();
  await form(page).getByLabel("Title").fill("Something else");
  await add(page, "Save");
  await expect(page.getByRole("button", { name: "Edit: Something else" })).toBeVisible();

  await goTo(page, "Calendar");
  await page.getByRole("button", { name: "Edit: Work (until 17:00)" }).click();
  await expect(form(page).getByLabel("Title")).toHaveValue("Work");
  await expect(form(page).getByLabel("Length")).toHaveValue("480");
  await form(page).getByLabel("Day", { exact: true }).fill("0026-12-28");
  await add(page, "Save");
  await expect(form(page).getByRole("alert")).toHaveText("Pick a day, with the year in full.");
  await form(page).getByLabel("Day", { exact: true }).fill(today);
  await form(page).getByLabel("Time").fill("10:00");
  await add(page, "Save");
  await expect(page.getByText("until 18:00")).toBeVisible();

  // Escape leaves everything as it was, and gives the focus back
  await page.getByRole("button", { name: "Edit: Work", exact: true }).click();
  await form(page).getByLabel("Title").fill("Nothing");
  await page.keyboard.press("Escape");
  await expect(form(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Edit: Work", exact: true })).toBeFocused();
});

for (const theme of ["light", "dark"] as const) {
  test(`every form fits a phone, ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await seedPlanner(page, { ...createInitialState(today), theme });
    await open(page);
    const fits = async (name: string) => {
      const sizes = await form(page).evaluate((el) => [el.scrollWidth, el.clientWidth]);
      expect(sizes[0], name).toBeLessThanOrEqual(sizes[1]);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `scratch/e2e-results/form-${name}-${theme}.png` });
      await page.keyboard.press("Escape");
      await expect(form(page)).toHaveCount(0);
    };
    await page.getByRole("button", { name: "Add a time block" }).click();
    await fits("block");
    await page.getByRole("button", { name: /^Edit: / }).first().click();
    await fits("task");
    for (const [hash, button, name] of [["money", "Add bill", "bill"], ["money", "Add a savings jar", "jar"], ["family", "Edit: Ana's birthday", "birthday"]]) {
      await page.goto(`/#${hash}`);
      await page.getByRole("button", { name: button }).click();
      await fits(name);
    }
    for (const hash of ["today", "calendar", "money", "family"]) {
      await page.goto(`/#${hash}`);
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), hash).toBeLessThanOrEqual(0);
    }
  });
}
