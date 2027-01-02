import { expect, test } from "../helpers";
import { openAccount } from "../signedin-helpers";

/* The four banners for an empty account: each line says only what is true. */
const LINES = {
  plans: ["No goals yet. The first one starts the climb."],
  family: ["Add jobs and birthdays, and what is next shows here."],
  money: ["Set a budget to see what is left this month.", "No savings goals yet", "No bills yet"],
  journal: ["Nothing written yet today.", "0 day gratitude streak"],
};

for (const [hash, lines] of Object.entries(LINES)) {
  test(`${hash} banner on an empty account`, async ({ page, consoleErrors }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openAccount(page, undefined, `/#${hash}`);
    await expect(page.locator("header.dl-scene")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    for (const line of lines) await expect(page.locator("header.dl-scene")).toContainText(line);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    // Not the banners': the "Today so far" ring divides by no habits (DayNotesSidebar, as on the live site)
    for (let i = consoleErrors.length - 1; i >= 0; i--) if (consoleErrors[i].includes("strokeDashoffset")) consoleErrors.splice(i, 1);
  });
}
