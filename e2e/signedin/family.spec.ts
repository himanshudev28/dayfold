/* Family for a real account that starts with nothing: a job, chores and a gift idea, by keyboard. */
import type { Locator, Page } from "@playwright/test";
import { expect, goTo, test } from "../helpers";
import { openAccount, savedAccount } from "../signedin-helpers";
import { toKey } from "../../src/lib/dates";
import { createEmptyState } from "../../src/lib/seed";

const press = async (target: Locator) => {
  await target.focus();
  await target.press("Enter");
};
const dialog = (page: Page, name: string) => page.getByRole("dialog", { name });

test("an empty account adds a job, chores and a gift idea by keyboard, and spins the wheel", async ({ page }) => {
  await openAccount(page);
  await goTo(page, "Family");

  await expect(page.getByText("No whose-turn jobs yet.")).toBeVisible();
  await press(page.getByRole("button", { name: "Add a job" }));
  const name = dialog(page, "New job").getByLabel("Name");
  await expect(name).toBeFocused();
  await name.fill("Washing up");
  await dialog(page, "New job").getByRole("radio", { name: "Cooking" }).focus();
  await page.keyboard.press("Space");
  await name.press("Enter");
  await expect(page.getByRole("button", { name: "Edit job: Washing up" })).toBeVisible();
  // The empty line that opened the form has gone
  await expect(page.getByRole("button", { name: "Add a job" })).toBeFocused();
  await expect.poll(async () => (await savedAccount(page))?.turnChores).toMatchObject([{ name: "Washing up", icon: "pan" }]);

  await press(page.getByRole("button", { name: "Washing up done. Pass to You" }));
  await expect(page.getByText("1 this week").or(page.getByText("You are leading this week"))).toBeVisible();
  await expect.poll(async () => (await savedAccount(page))?.family[0]).toMatchObject({ helpedCount: 1, weekHelped: 1 });

  const spin = page.getByRole("button", { name: "Spin the chore wheel" });
  await expect(spin).toBeDisabled();
  await press(page.getByRole("button", { name: "Add a chore" }));
  const chore = page.getByLabel("Add to chores");
  await expect(chore).toBeFocused();
  for (const words of ["Iron shirts", "Water plants"]) {
    await chore.fill(words);
    await chore.press("Enter");
  }

  // Rename from the card: the drawer opens on that item, and Escape leaves the rename first
  await press(page.getByRole("button", { name: "Rename Iron shirts" }));
  const drawer = dialog(page, "Shared chores");
  const field = drawer.getByLabel("Rename Iron shirts");
  await expect(field).toBeFocused();
  await field.fill("Iron the shirts");
  await field.press("Enter");
  await expect(drawer.getByRole("button", { name: "Rename Iron the shirts" })).toBeFocused();
  await press(drawer.getByRole("button", { name: "Iron the shirts: mark done" }));
  await press(drawer.getByRole("button", { name: "Clear ticked (1)" }));
  await expect(drawer.getByRole("button", { name: "Rename Iron the shirts" })).toHaveCount(0);
  await press(drawer.getByRole("status").getByRole("button", { name: "Undo" }));
  await expect(drawer.getByRole("button", { name: "Rename Iron the shirts" })).toBeVisible();
  await press(drawer.getByRole("button", { name: "Iron the shirts: mark not done" }));
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);

  await expect(spin).toBeEnabled();
  await press(spin);
  await expect(page.getByRole("button", { name: /^Give (Iron the shirts|Water plants) to You$/ })).toBeVisible({ timeout: 10_000 });

  await press(page.getByRole("button", { name: "Add a birthday" }));
  await page.getByRole("dialog").getByLabel("Name").fill("Asha");
  await page.getByRole("dialog").getByLabel("Name").press("Enter");
  const idea = page.getByLabel("Add a gift idea for Asha");
  await idea.fill("A kite");
  await idea.press("Enter");
  await press(page.getByRole("button", { name: "Edit gift idea: A kite" }));
  await page.getByLabel("Change gift idea: A kite").fill("A red kite");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await savedAccount(page))?.birthdays[0]?.gifts).toMatchObject([{ text: "A red kite" }]);

  // A deleted job comes back with Undo
  await press(page.getByRole("button", { name: "Edit job: Washing up" }));
  await press(dialog(page, "Edit job").getByRole("button", { name: "Delete" }));
  await expect(page.getByText("No whose-turn jobs yet.")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Edit job: Washing up" })).toBeVisible();
});

for (const scheme of ["light", "dark"] as const) {
  test(`Family on a phone, reduced motion, ${scheme}: nothing runs off the side`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openAccount(page, { ...createEmptyState(toKey(new Date())), theme: scheme });
    const nav = page.getByRole("navigation", { name: "Mobile navigation" });
    await nav.getByRole("button", { name: "Family", exact: true }).click();
    await page.getByRole("button", { name: "Add a job" }).click();
    await page.getByLabel("Name").fill("A rather long job name for a narrow phone");
    await page.getByRole("button", { name: "Add job", exact: true }).click();
    await page.getByRole("button", { name: "Open the whole list" }).click();
    const box = await page.getByRole("dialog", { name: "Shared chores" }).boundingBox();
    expect(box).toMatchObject({ x: 0, width: 390, height: 844 });
    await page.keyboard.press("Escape");
    expect(await page.locator("main").evaluate((m) => m.scrollWidth - m.clientWidth)).toBeLessThanOrEqual(0);
  });
}
