/* The demo's Library keeps everything it had, and what is logged is added on top. */
import { expect, goTo, open, saved, test } from "./helpers";

test("the demo's history, cards and goals are as built, and pages add to them", async ({ page }) => {
  await open(page);
  await goTo(page, "Library");
  const main = page.locator("main");
  const bars = () => main.locator("[data-bar]").evaluateAll((all) => all.map((b) => Number(b.getAttribute("data-pages"))));
  await expect(main.locator("[data-bar]")).toHaveCount(14);
  expect(await bars()).toEqual([22, 35, 18, 0, 41, 30, 26, 12, 38, 44, 20, 0, 33, 14]);
  await expect(main).toContainText("24 books in");
  await expect(main).toContainText("avg 28");
  await expect(page.getByTestId("twelve-weeks")).toContainText("3-day run");
  await expect(page.getByTestId("language")).toContainText("Card 1 of 4");
  await expect(page.getByTestId("language").getByRole("heading", { name: "Spanish" })).toBeVisible();

  await main.getByRole("button", { name: "+10 pages" }).click();
  await expect(main.locator("[data-bar]").last()).toHaveAttribute("data-pages", "24");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(main.locator("[data-bar]").last()).toHaveAttribute("data-pages", "14");

  await page.getByTestId("language").getByRole("button", { name: "Got it" }).click();
  await expect(page.getByTestId("language")).toContainText("Card 2 of 4");
  // Practising writes nothing of one's own: the built-in cards stay built in
  await expect.poll(async () => (await saved(page)).flashcardIndex).toBe(1);
  expect((await saved(page)).extras?.lists?.cards).toBeUndefined();
});
