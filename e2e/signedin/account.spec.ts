import { expect, goTo, quickAdd, STORAGE_KEY, test, VIEWS } from "../helpers";
import { ACCOUNT_KEY, loaded, openAccount, savedAccount } from "../signedin-helpers";

test("opens as a real, empty account, on every page", async ({ page }) => {
  await openAccount(page);
  await expect(page.getByText("Test Person").or(page.getByText(/, Test\b/)).first()).toBeVisible();
  // The seed can be read back even if the app never loaded it, so look at the screen too:
  // Today is where the demo planner would show these
  for (const view of VIEWS) {
    await expect(page.locator("main")).not.toContainText(/Monsoon Clockmaker|\bGoa\b/);
    await goTo(page, view);
  }
  await expect(page.locator("main")).not.toContainText(/Monsoon Clockmaker|\bGoa\b/);
  const state = await savedAccount(page);
  expect(state?.tasks).toEqual([]);
  expect(state?.journalEntries).toEqual([]);
});

test("keeps an edit in the account's copy, not in a guest's", async ({ page }) => {
  await openAccount(page);
  await quickAdd(page, "Water the account plant");
  await expect.poll(async () => (await savedAccount(page))?.tasks.map((t) => t.title)).toEqual(["Water the account plant"]);
  await page.reload();
  await loaded(page);
  await expect(page.getByText("Water the account plant").first()).toBeVisible();
  const keys = await page.evaluate(() => Object.keys(window.localStorage));
  expect(keys).toContain(ACCOUNT_KEY);
  expect(keys).not.toContain(STORAGE_KEY);
});
