/* Family in the demo: one job, one chore and one gift idea changed, and the week's chart. */
import { expect, goTo, open, saved, test } from "./helpers";

test("the demo's job, chore and gift idea can each be changed", async ({ page }) => {
  await open(page);
  await goTo(page, "Family");

  await page.getByRole("button", { name: /^Edit job: / }).first().click();
  const name = page.getByRole("dialog", { name: "Edit job" }).getByLabel("Name");
  await name.fill("Car polish");
  await name.press("Enter");
  await expect(page.getByRole("button", { name: "Edit job: Car polish" })).toBeVisible();

  await expect(page.getByText(/You\s+are leading this week/)).toBeVisible();
  const total = async () => (await saved(page)).family.reduce((n: number, m: { helpedCount: number }) => n + m.helpedCount, 0);
  const before = await total();
  await page.getByRole("button", { name: /^Car polish done/ }).click();
  await expect.poll(total).toBe(before + 1);
  await expect(page.getByText(`${before + 1} in all`)).toBeVisible();

  await page.getByRole("button", { name: "Open the whole list" }).click();
  const drawer = page.getByRole("dialog", { name: "Shared chores" });
  await drawer.getByRole("button", { name: /^Rename / }).first().click();
  const field = drawer.getByRole("textbox", { name: /^Rename / });
  await field.fill("Sweep the porch");
  await field.press("Enter");
  await expect(drawer.getByRole("button", { name: "Rename Sweep the porch" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: /^Edit gift idea: / }).first().click();
  const gift = page.getByRole("textbox", { name: /^Change gift idea: / });
  await gift.fill("A paper kite");
  await gift.press("Enter");
  await expect(page.getByRole("button", { name: "Edit gift idea: A paper kite" })).toBeVisible();
});

test("renaming never loses the keyboard's place or the typed words", async ({ page }) => {
  await open(page);
  await goTo(page, "Family");
  const drawer = page.getByRole("dialog", { name: "Shared chores" });

  // From the card and back: focus returns to the card's own Rename button
  const onCard = page.getByRole("button", { name: /^Rename / }).first();
  const label = (await onCard.getAttribute("aria-label"))!;
  await onCard.press("Enter");
  await expect(drawer.getByRole("textbox", { name: label })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(drawer.getByRole("button", { name: label })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(page.getByRole("button", { name: label })).toBeFocused();

  // Escape drops the words and stays on the item
  await page.getByRole("button", { name: "Open the whole list" }).click();
  const item = drawer.getByRole("button", { name: label });
  await item.press("Enter");
  await page.keyboard.type(" dropped");
  await page.keyboard.press("Escape");
  await expect(item).toBeFocused();

  // Tab reaches Save, and moving on from it saves
  await item.press("Enter");
  await page.keyboard.press("End");
  await page.keyboard.type(" A");
  await page.keyboard.press("Tab");
  await expect(drawer.getByRole("button", { name: "Save name" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(drawer.getByRole("button", { name: `Delete ${label.slice(7)} A` })).toBeFocused();

  // A press outside keeps the words and leaves the drawer open
  await drawer.getByRole("button", { name: `${label} A` }).press("Enter");
  await page.keyboard.press("End");
  await page.keyboard.type(" B");
  await page.mouse.click(20, 450);
  await expect(drawer.getByRole("button", { name: `${label} A B` })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);

  // A gift idea's Save button is reachable too
  const pencil = page.getByRole("button", { name: /^Edit gift idea: / }).first();
  await pencil.press("Enter");
  await page.keyboard.press("End");
  await page.keyboard.type(" C");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Save gift idea" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: /^Edit gift idea: .* C$/ })).toBeFocused();
});

test("saving a job deleted in another window says so", async ({ page, context }) => {
  await open(page);
  await goTo(page, "Family");
  await page.getByRole("button", { name: /^Edit job: / }).first().click();
  const name = page.getByRole("dialog", { name: "Edit job" }).getByLabel("Name");
  const job = await name.inputValue();

  const other = await context.newPage();
  await open(other);
  await goTo(other, "Family");
  await other.getByRole("button", { name: `Edit job: ${job}` }).click();
  await other.getByRole("dialog", { name: "Edit job" }).getByRole("button", { name: "Delete" }).click();
  await expect(other.getByRole("button", { name: `Edit job: ${job}` })).toHaveCount(0);

  await page.bringToFront();
  await expect(page.getByRole("button", { name: `Edit job: ${job}` })).toHaveCount(0);
  await name.fill("Too late");
  await name.press("Enter");
  await expect(page.getByText("Not saved")).toBeVisible();
});
