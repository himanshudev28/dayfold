/** The cards of Today below "Your day", in the demo: habits by keyboard, a task's details, the look back. */
import type { Locator, Page } from "@playwright/test";
import { expect, open, saved, test } from "./helpers";

const habits = (page: Page) => page.locator("#today-habits");
const list = (page: Page) => page.locator("[data-rows]").filter({ has: page.getByRole("heading", { name: "Today's list" }) });

async function press(target: Locator) {
  await target.focus();
  await expect(target).toBeFocused();
  await target.press("Enter");
}

test("adds, renames and deletes a habit by keyboard, with Undo", async ({ page }) => {
  await open(page);
  const card = habits(page);

  await press(card.getByRole("button", { name: "Add habit", exact: true }));
  const form = card.getByRole("form", { name: "New habit" });
  await expect(form.getByLabel("Habit name")).toBeFocused();
  await page.keyboard.type("Stretch");
  await form.getByRole("radio", { name: "Sleep" }).focus();
  await page.keyboard.press("Space");
  await form.getByRole("radio", { name: "Pink" }).focus();
  await page.keyboard.press("Space");
  await press(form.getByRole("button", { name: "Add habit" }));
  await expect(card.getByText("Stretch", { exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: "Add habit", exact: true })).toBeFocused();
  await expect.poll(async () => (await saved(page)).habits.at(-1)).toMatchObject({ name: "Stretch", icon: "sleep", tone: "pink" });

  await press(card.getByRole("button", { name: "Edit habits" }));
  await press(card.getByRole("button", { name: "Edit Stretch" }));
  const edit = card.getByRole("form", { name: "Edit Stretch" });
  await expect(edit.getByLabel("Habit name")).toBeFocused();
  await edit.getByLabel("Habit name").fill("Yoga");
  await page.keyboard.press("Enter");
  await expect(card.getByRole("button", { name: "Edit Yoga" })).toBeFocused();

  // Escape leaves the form as it was
  await page.keyboard.press("Enter");
  await card.getByLabel("Habit name").fill("Nothing");
  await page.keyboard.press("Escape");
  await expect(card.getByRole("button", { name: "Edit Yoga" })).toBeFocused();

  await press(card.getByRole("button", { name: "Delete Yoga" }));
  await expect(card.getByText("Yoga", { exact: true })).toHaveCount(0);
  await press(page.getByRole("button", { name: "Undo" }));
  await expect(card.getByText("Yoga", { exact: true })).toBeVisible();
});

test("opens a task, keeps its note and steps, and starts a sprint on it", async ({ page }) => {
  await open(page);
  const card = list(page);
  await page.getByLabel("New task").fill("Draft the letter");
  await expect(list(page).getByRole("button", { name: "Add", exact: true })).toBeEnabled();
  await page.getByLabel("New task").press("Enter");
  await expect(page.getByLabel("New task")).toHaveValue("");
  const chevron = card.getByRole("button", { name: "Details of Draft the letter" });
  await press(chevron);
  await expect(chevron).toHaveAttribute("aria-expanded", "true");

  await card.getByLabel("Note for Draft the letter").fill("Keep it short");
  const field = card.getByLabel("New step for Draft the letter");
  await field.fill("Outline");
  await field.press("Enter");
  await field.fill("Send");
  await field.press("Enter");
  await press(card.getByRole("button", { name: "Outline", exact: true }));
  await expect(card.getByRole("button", { name: "Outline", exact: true })).toHaveAttribute("aria-pressed", "true");
  await press(card.getByRole("button", { name: "Remove step Send" }));
  await expect(field).toBeFocused();
  const task = async () => (await saved(page)).tasks.find((t: { title: string }) => t.title === "Draft the letter");
  await expect.poll(task).toMatchObject({ note: "Keep it short", subtasks: [{ text: "Outline", done: true }] });
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(async () => (await task()).subtasks.map((s: { text: string }) => s.text)).toEqual(["Outline", "Send"]);

  await press(card.getByRole("button", { name: "Focus on this for 25 minutes" }));
  const focus = page.locator("#today-focus");
  await expect(focus.getByRole("button", { name: "Pause" })).toBeVisible();
  await expect(focus.getByRole("combobox", { name: "Task to focus on" }).locator("option:checked")).toContainText("Draft the letter");
});

test("looks back at yesterday in a sheet that changes nothing", async ({ page }) => {
  await open(page);
  const link = page.getByRole("button", { name: "Look back at yesterday" });
  const before = JSON.stringify((await saved(page)).days);
  await press(link);
  const sheet = page.getByRole("dialog", { name: /^Look back/ });
  await expect(sheet).toBeVisible();
  for (const title of ["MOOD", "FOCUS", "TASKS", "PLAN", "HABITS"]) await expect(sheet.getByRole("heading", { name: title })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Later day" })).toBeDisabled();
  const heading = sheet.getByRole("heading", { level: 2 });
  const yesterday = await heading.innerText();
  await sheet.getByRole("button", { name: "Earlier day" }).click();
  await expect(heading).not.toHaveText(yesterday);
  // At the oldest record the arrow is off but keeps the keyboard
  const earlier = sheet.getByRole("button", { name: "Earlier day" });
  await earlier.focus();
  for (let i = 0; i < 40 && !(await earlier.isDisabled()); i++) await page.keyboard.press("Enter");
  await expect(earlier).toBeDisabled();
  await expect(earlier).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(link).toBeFocused();
  expect(JSON.stringify((await saved(page)).days)).toBe(before);
});
