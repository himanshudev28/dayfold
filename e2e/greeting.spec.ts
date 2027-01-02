import { expect, goTo, open, pageWords, test, VIEWS } from "./helpers";

test("a visitor is wished well without a name, on every page", async ({ page }) => {
  await page.clock.install({ time: new Date(2027, 2, 10, 14, 0) });
  await open(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Good afternoon.");
  for (const view of VIEWS) {
    await goTo(page, view);
    expect(await pageWords(page), view).not.toContain("Himanshu");
  }
  await goTo(page, "Today");
  await page.getByRole("button", { name: "Close the day" }).first().click();
  await expect(page.getByRole("heading", { name: /^Rest well/ })).toHaveText("Rest well.", { timeout: 10_000 });
});

test("every letter can be typed in a window, n included", async ({ page }) => {
  await open(page);
  await goTo(page, "Library");
  await page.getByRole("button", { name: "Add book" }).first().click();
  const title = page.getByRole("dialog").getByLabel("Title");
  await title.click();
  await title.pressSequentially("Nine New Nations");
  await expect(title).toHaveValue("Nine New Nations");
});

test("the visitor is spoken to as you on the Family page", async ({ page }) => {
  await open(page);
  await goTo(page, "Family");
  await expect(page.getByText(/You\s+are leading this week/)).toBeVisible();
  expect(await pageWords(page)).not.toMatch(/You is|You's/);
  await page.getByRole("button", { name: "School run done. Pass to You" }).click();
  await expect(page.getByText("Your turn", { exact: true })).toBeVisible();
});
