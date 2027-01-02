import { expect, open, saved, settle, test } from "./helpers";

test("Day notes says the planner is saved on this device", async ({ page }) => {
  await open(page);
  await expect(page.getByText("Up next · thoughts · Saved on this device")).toBeVisible();
});

test("Quick add confirms once, in its own window", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Quick add", exact: true }).click();
  await page.getByLabel("What to add").fill("Post the parcel");
  await page.getByLabel("What to add").press("Enter");
  await expect(page.getByRole("dialog", { name: "Quick add" }).getByRole("status")).toContainText("Post the parcel");
  await expect(page.getByText("Task added")).toHaveCount(0);
});

test("Close the day shows the postcard and leaves you where you were", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Close the day" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Close the day" });
  await dialog.getByRole("button", { name: "Skip" }).click();
  await expect(dialog.getByRole("heading", { name: "Rest well." })).toBeFocused();
  await expect(dialog.getByRole("term")).toHaveCount(9);
  await dialog.getByLabel("One line for tomorrow").fill("Start with the calm thing");
  await dialog.getByRole("button", { name: "Good night" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Good (morning|afternoon|evening|night)/);
  await expect
    .poll(async () => (await saved(page)).journalEntries[0].body)
    .toBe("Start with the calm thing");
});

test("the keyboard stays in Close the day when the winding ends on its own", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: /close (the |my )?day/i }).first().click();
  const dialog = page.getByRole("dialog", { name: "Close the day" });
  await dialog.getByRole("button", { name: "Skip" }).focus();
  await expect(dialog.getByRole("heading", { name: "Rest well." })).toBeFocused();
});

test("a guest's week counts as reviewed with nothing typed", async ({ page }) => {
  await open(page);
  await page.goto("/#plans");
  await page.getByRole("tab", { name: "Review", exact: true }).click();
  await page.getByRole("button", { name: /^(Start|Edit) review$/ }).click();
  const dialog = page.getByRole("dialog", { name: "Weekly review" });
  for (let i = 0; i < 4; i++) await dialog.getByRole("button", { name: "Next", exact: true }).click();
  await dialog.getByRole("button", { name: "Finish review" }).click();
  await settle(page);
  expect(Object.values((await saved(page)).weeklyReviews)).toContainEqual({ highlight: "", nextFocus: "" });
});
