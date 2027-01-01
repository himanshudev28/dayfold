/* Health in the signed-out demo: the built-in content is as it was, and Start workout opens Practice. */
import { expect, open, saved, test } from "./helpers";

for (const theme of ["light", "dark"] as const) {
  test(`shows the built-in meals and workout name, ${theme}`, async ({ page }) => {
    await open(page);
    if (theme === "dark") await page.getByRole("button", { name: "Switch to dark mode" }).first().click();
    await page.goto("/#health");
    const main = page.locator("main");
    await expect(page.getByRole("heading", { level: 1, name: "Look after you, today" })).toBeVisible();
    await expect(main).toContainText("This week's meals");
    for (const meal of ["Lentil soup", "Chickpea curry", "Pasta primavera", "Salmon + greens", "Veggie tacos", "Shakshuka", "Roast + veg"]) {
      await expect(main.getByRole("button", { name: `Edit ${meal}` })).toBeVisible();
    }
    await expect(main.getByRole("button", { name: /Upper body \+ core ?, rename workout/ })).toBeVisible();
    await expect(main).toContainText("Goal: 8 glasses a day");
    expect((await saved(page)).extras).toBeUndefined();
  });
}

test("Start workout opens the Practice page on Gym", async ({ page }) => {
  await open(page);
  await page.goto("/#health");
  await page.getByRole("button", { name: "Start workout" }).press("Enter");
  await expect(page).toHaveURL(/#practice$/);
  expect(await page.evaluate(() => sessionStorage.getItem("dayfold_practice_routine"))).toBe("gym");
  await expect(page.locator("main")).toContainText("Gym");
});

test("says the workout name was reset when the demo's own comes back", async ({ page }) => {
  await open(page);
  await page.goto("/#health");
  const button = page.locator("main").getByRole("button", { name: /rename workout/ });
  for (const [name, said] of [["Legs", "Workout renamed"], ["", "Workout name reset"]]) {
    await button.click();
    await page.getByLabel("Workout name").fill(name);
    await page.keyboard.press("Enter");
    await expect(page.getByText(said, { exact: true })).toBeVisible();
  }
  await expect(button).toHaveAccessibleName(/Upper body \+ core/);
});
