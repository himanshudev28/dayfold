/* Settings for a real account: the name starts as the account's, choices are kept in its copy. */
import { expect, settle, test } from "../helpers";
import { openAccount, savedAccount } from "../signedin-helpers";
import { createEmptyState, createInitialState } from "../../src/lib/seed";
import { toKey } from "../../src/lib/dates";

/* One habit: with none, the sidebar's habit ring divides by nothing and React logs it */
const account = () => {
  const day = toKey(new Date());
  return { ...createEmptyState(day), habits: createInitialState(day).habits.slice(0, 1) };
};

test("choices of an account are kept, and the demo's portrait is not theirs", async ({ page }) => {
  await openAccount(page, account(), "/#settings");
  const you = page.getByRole("region", { name: "You", exact: true });
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
  await expect(you.getByRole("img", { name: "Your photo" })).toHaveCount(0);
  await expect(you.getByRole("button", { name: "Add photo" })).toBeVisible();
  await expect(page.getByTestId("last-backup")).toContainText("No backup saved on this device yet");

  const dark = page.getByRole("group", { name: "Theme" }).getByRole("radio", { name: "Dark" });
  await dark.focus();
  await page.keyboard.press("Space");
  const money = page.getByRole("switch", { name: "Show the Money page", exact: true });
  await money.focus();
  await page.keyboard.press("Enter");
  await settle(page);
  await page.reload();
  await expect(dark).toBeChecked();
  await expect(money).not.toBeChecked();
  await expect(page.locator(".dl").first()).toHaveAttribute("data-theme", "dark");
  await expect.poll(async () => (await savedAccount(page))?.prefs?.set).toMatchObject({ look: "dark", hiddenPages: ["money"] });
});

test("a name and hidden Today cards of their own stay", async ({ page }) => {
  await openAccount(page, account(), "/#settings");
  // The page's own code arrives after the planner does
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible({ timeout: 30_000 });
  const name = page.getByRole("region", { name: "You", exact: true }).getByLabel("Name");
  await name.fill("Asha");
  await name.press("Enter");
  const mood = page.getByRole("switch", { name: "Show How are you today? on Today", exact: true });
  await mood.focus();
  await page.keyboard.press("Space");
  await expect.poll(async () => (await savedAccount(page))?.prefs?.set, { timeout: 15_000 }).toMatchObject({
    name: "Asha",
    hiddenCards: ["mood"],
  });
  await page.reload();
  await expect(page.locator(".dl:not([data-settling])")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(name).toHaveValue("Asha");
  await expect(mood).not.toBeChecked();
});
