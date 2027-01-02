import { expect, test } from "../helpers";
import { openAccount, savedAccount } from "../signedin-helpers";
import type { Page } from "@playwright/test";

const review = async (page: Page) => {
  await page.getByRole("tab", { name: "Review", exact: true }).click();
  await page.getByRole("button", { name: /^(Start|Edit) review$/ }).click();
  return page.getByRole("dialog", { name: "Weekly review" });
};
const reviews = async (page: Page) => Object.values((await savedAccount(page))!.weeklyReviews);

test("never says only this device to an account without saying why", async ({ page }) => {
  await openAccount(page);
  // This build reaches no server, so the account is offline
  await expect(page.getByText("Up next · thoughts · Offline, will sync")).toBeVisible();
});

test("finishing a review with nothing typed writes nothing over another device's", async ({ page }) => {
  await openAccount(page, undefined, "/#plans");
  const dialog = await review(page);
  for (let i = 0; i < 4; i++) await dialog.getByRole("button", { name: "Next", exact: true }).click();
  await dialog.getByRole("button", { name: "Finish review" }).click();
  await expect(dialog.getByText(/^Nothing written this time\. Week \d+ isn't marked as reviewed\.$/)).toBeVisible();
  await expect(page.getByText("Week reviewed!")).toHaveCount(0);
  await page.waitForTimeout(800);
  expect(await reviews(page)).toEqual([]);
});

test("writing only next week's focus writes no blank highlight", async ({ page }) => {
  await openAccount(page, undefined, "/#plans");
  const dialog = await review(page);
  await dialog.getByRole("button", { name: "Next week" }).click();
  await dialog.getByLabel("Priority 1", { exact: true }).fill("Sleep early");
  await expect.poll(() => reviews(page)).toEqual([{ priorities: ["Sleep early", "", ""], nextFocus: "Sleep early" }]);
});
