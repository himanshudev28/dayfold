import { expect, open, saved, test } from "./helpers";

test("the demo shows the starters without saving them, and the address opens the page", async ({ page }) => {
  await open(page);
  await page.getByRole("navigation", { name: "Primary" }).getByRole("button", { name: "Practice", exact: true }).click();
  await expect(page).toHaveURL(/#practice$/);
  const moves = page.getByRole("list", { name: "Yoga moves" });
  await expect(moves.getByRole("heading")).toHaveCount(8);
  await expect(page.getByText("A sample routine.")).toBeVisible();
  expect((await saved(page)).extras?.lists?.yoga).toBeUndefined();
  // Every picture arrived
  await expect.poll(() => moves.locator("img").evaluateAll((all) => all.filter((i) => (i as HTMLImageElement).naturalWidth > 0).length)).toBe(8);

  // The address alone opens it; the page's own code may still be on its way
  await page.reload();
  await expect(moves.getByRole("heading")).toHaveCount(8, { timeout: 20_000 });
  await page.getByRole("button", { name: "Routine: Yoga" }).click();
  await expect(page.getByRole("listbox", { name: "Routine" })).toBeFocused();
  await page.keyboard.press("End");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Routine: Yoga" })).toBeFocused();

  await page.getByRole("button", { name: "Start yoga" }).press("Enter");
  const player = page.getByRole("dialog", { name: "Yoga player" });
  await expect(player.getByRole("button", { name: "Pause" })).toBeFocused();
  await expect(player.getByRole("heading", { name: "Mountain pose" })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(player.getByText("Rest, then")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(player).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Start yoga" })).toBeFocused();

  // Start picks the paused session up; another routine asks for a second press
  await page.keyboard.press("Enter");
  await expect(player.getByText("Rest, then")).toBeVisible();
  // The keyboard is in the player before Escape, and the player is gone before the next key
  await expect.poll(() => player.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(player).toHaveCount(0);
  await page.getByRole("button", { name: "Routine: Yoga" }).press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Start gym" }).click();
  await expect(page.getByText("Yoga is paused. Press start again to end it and begin gym.")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Resumed from the card, which is gone by then: the focus lands on Start
  await page.getByRole("button", { name: "Resume" }).press("Enter");
  await expect(player.getByText("Rest, then")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Start gym" })).toBeFocused();
  await page.getByRole("button", { name: "End it" }).click();
  await expect(page.getByText("Yoga is paused.")).toHaveCount(0);
});
