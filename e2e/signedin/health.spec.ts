/* Health as a real account: meals, the workout name and the goals are the person's own, all by keyboard. */
import type { Locator, Page } from "@playwright/test";
import { toKey } from "../../src/lib/dates";
import { createEmptyState } from "../../src/lib/seed";
import type { PlannerState } from "../../src/lib/types";
import { expect, test } from "../helpers";
import { openAccount, savedAccount } from "../signedin-helpers";

const account = (theme: PlannerState["theme"] = "light"): PlannerState => ({ ...createEmptyState(toKey(new Date())), theme });

const main = (page: Page) => page.locator("main");
const dialog = (page: Page, name: string) => page.getByRole("dialog", { name });

/** Focuses the control and presses Enter, as a keyboard user does once there. */
async function press(page: Page, target: Locator, key = "Enter") {
  await target.focus();
  await page.keyboard.press(key);
}

/** The Undo of the pop-up with this title; the one before it may still be on screen. */
async function undo(page: Page, title: string) {
  await expect(page.getByText(title, { exact: true })).toBeVisible();
  const button = page.getByRole("button", { name: "Undo", exact: true });
  await expect(button).toHaveCount(1);
  await button.click();
}

for (const [name, theme, viewport, motion] of [
  ["light", "light", { width: 1440, height: 900 }, "no-preference"],
  ["dark", "dark", { width: 1440, height: 900 }, "no-preference"],
  ["on a phone", "dark", { width: 390, height: 844 }, "no-preference"],
  ["with reduced motion", "light", { width: 390, height: 844 }, "reduce"],
] as const) {
  test.describe(name, () => {
    test.use({ viewport, hasTouch: viewport.width < 500, reducedMotion: motion });

    test(`adds a meal, renames the workout and changes the water goal, ${name}`, async ({ page }) => {
      await openAccount(page, account(theme), "/#health");
      await expect(page.getByRole("heading", { level: 1, name: "Look after you, today" })).toBeVisible();
      await expect(main(page).getByText("No meal ideas yet")).toBeVisible();
      await expect(main(page)).not.toContainText(/Lentil soup|Poha|Grocery list|Upper body/);

      // A meal of one's own, then to the groceries
      await press(page, main(page).getByRole("button", { name: "Add a meal idea" }));
      const form = dialog(page, "New meal idea");
      await expect(form.getByLabel("Name")).toBeFocused();
      await page.keyboard.type("Dal and rice");
      await page.keyboard.press("Tab");
      await page.keyboard.type("Toor dal\nRice");
      await press(page, form.getByRole("button", { name: "Add meal" }));
      await expect(form).toHaveCount(0);
      const tile = main(page).getByRole("button", { name: "Dal and rice", exact: true });
      await expect(tile).toHaveAttribute("aria-pressed", "false");
      await press(page, tile);
      await expect(tile).toHaveAttribute("aria-pressed", "true");
      await expect(main(page).getByRole("button", { name: "Toor dal" })).toBeVisible();
      await press(page, main(page).getByRole("button", { name: "Rice", exact: true }), "Space");
      await expect(main(page).getByText("1/2 in basket")).toBeVisible();

      // The workout's name, with Undo
      await press(page, main(page).getByRole("button", { name: /Name this workout/ }));
      await expect(page.getByLabel("Workout name")).toBeFocused();
      await page.keyboard.type("Push day");
      await page.keyboard.press("Enter");
      await expect(main(page).getByRole("button", { name: /Push day ?, rename workout/ })).toBeFocused();

      // The water goal
      await press(page, main(page).getByRole("button", { name: /change water goal/ }));
      const goal = page.getByLabel("Water goal in glasses a day");
      await goal.fill("40");
      await page.keyboard.press("Enter");
      await expect(main(page).getByRole("alert")).toHaveText("Enter a number from 1 to 12.");
      await goal.fill("10");
      await page.keyboard.press("Enter");
      await expect(main(page).getByText("0 of 10 glasses")).toBeVisible();

      await expect
        .poll(async () => {
          const s = await savedAccount(page);
          return s && [s.waterGoal, s.plannedMeals.length, s.groceries.length, JSON.stringify(s.extras)];
        })
        .toEqual([10, 1, 1, expect.stringMatching(/Push day.*Dal and rice|Dal and rice.*Push day/)]);

      // Nothing wider than the screen, and fingers get 44px
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      if (viewport.width < 500) {
        for (const button of [/Push day/, /change water goal/, /change step goal/, "Edit Dal and rice", "Add a meal idea", "Type the times"]) {
          expect((await main(page).getByRole("button", { name: button }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
        }
      }
    });
  });
}

test("edits, moves, deletes and brings back a meal", async ({ page }) => {
  await openAccount(page, account(), "/#health");
  const add = async (name: string) => {
    await main(page).getByRole("button", { name: "Add a meal idea" }).click();
    await dialog(page, "New meal idea").getByLabel("Name").fill(name);
    await page.keyboard.press("Enter");
    await expect(dialog(page, "New meal idea")).toHaveCount(0);
  };
  const names = () => main(page).getByRole("button", { name: /^Edit (Poha|Dal|Khichdi)/ }).evaluateAll((all) => all.map((b) => b.getAttribute("aria-label")));
  await add("Poha");
  await add("Dal");

  await press(page, main(page).getByRole("button", { name: "Edit Dal" }));
  const form = dialog(page, "Edit meal idea");
  await press(page, form.getByRole("button", { name: "Move earlier" }));
  await expect(form.getByText("1 of 2")).toBeVisible();
  await form.getByLabel("Name").fill("Khichdi");
  await press(page, form.getByRole("button", { name: "Save" }));
  await expect.poll(names).toEqual(["Edit Khichdi", "Edit Poha"]);

  await press(page, main(page).getByRole("button", { name: "Edit Khichdi" }));
  await press(page, form.getByRole("button", { name: "Delete meal idea" }));
  await expect.poll(names).toEqual(["Edit Poha"]);
  await expect(main(page).getByRole("button", { name: "Add a meal idea" })).toBeFocused();
  await undo(page, "Meal deleted");
  await expect.poll(names).toEqual(["Edit Khichdi", "Edit Poha"]);
});

test("sets the step goal and the sleep times by typing, with Undo", async ({ page }) => {
  await openAccount(page, account(), "/#health");
  await press(page, main(page).getByRole("button", { name: /change step goal/ }));
  await page.getByLabel("Step goal a day").fill("10000");
  await page.keyboard.press("Enter");
  await expect(main(page).getByText("/ 10,000 steps")).toBeVisible();

  await press(page, main(page).getByRole("button", { name: "Type the times" }));
  await expect(page.getByLabel("Bedtime").first()).toBeVisible();
  const bed = main(page).locator('input[type="time"]').first();
  await expect(bed).toHaveValue("");
  await bed.fill("22:30");
  await main(page).locator('input[type="time"]').last().fill("06:30");
  await press(page, main(page).getByRole("button", { name: "Save times" }));
  await expect(main(page).getByText("8h 0m")).toBeVisible();
  await undo(page, "Sleep times saved");
  await expect(main(page).getByText("No night set")).toBeVisible();
  await expect.poll(async () => (await savedAccount(page))?.stepsGoal).toBe(10000);
});

test("keeps the keyboard after the first meal, and says what it will not keep", async ({ page }) => {
  await openAccount(page, account(), "/#health");
  const add = main(page).getByRole("button", { name: "Add a meal idea" });
  await press(page, add);
  const form = dialog(page, "New meal idea");
  await form.getByLabel("Name").fill("Dal");
  await form.getByLabel("Ingredients").fill("x".repeat(41));
  await press(page, form.getByRole("button", { name: "Add meal" }));
  await expect(form.getByRole("alert")).toContainText("40 characters");
  await form.getByLabel("Ingredients").fill("Paneer (200g, cubed)");
  await press(page, form.getByRole("button", { name: "Add meal" }));
  await expect(form).toHaveCount(0);
  await expect(add).toBeFocused();
  await expect.poll(async () => JSON.stringify((await savedAccount(page))?.extras)).toContain("Paneer (200g, cubed)");

  // Deleting the only meal takes its buttons and the "Add" under them
  await press(page, main(page).getByRole("button", { name: "Edit Dal" }));
  await press(page, dialog(page, "Edit meal idea").getByRole("button", { name: "Delete meal idea" }));
  await expect(main(page).getByText("No meal ideas yet")).toBeVisible();
  await expect(add).toBeFocused();
});

test("says so when the meal being edited was deleted in another window", async ({ page, context }) => {
  await openAccount(page, account(), "/#health");
  await main(page).getByRole("button", { name: "Add a meal idea" }).click();
  await dialog(page, "New meal idea").getByLabel("Name").fill("Poha");
  await page.keyboard.press("Enter");
  await expect.poll(async () => JSON.stringify((await savedAccount(page))?.extras)).toContain("Poha");
  await press(page, main(page).getByRole("button", { name: "Edit Poha" }));

  const other = await context.newPage();
  await openAccount(other, account(), "/#health");
  await main(other).getByRole("button", { name: "Edit Poha" }).click();
  await dialog(other, "Edit meal idea").getByRole("button", { name: "Delete meal idea" }).click();
  await expect(main(other).getByText("No meal ideas yet")).toBeVisible();

  await page.bringToFront();
  await expect(main(page).getByText("No meal ideas yet")).toBeVisible();
  const form = dialog(page, "Edit meal idea");
  await form.getByLabel("Name").fill("Upma");
  await press(page, form.getByRole("button", { name: "Save" }));
  await expect(page.getByText("Not saved", { exact: true })).toBeVisible();
  await expect(add(page)).toBeFocused();
  await other.close();
});

const add = (page: Page) => main(page).getByRole("button", { name: "Add a meal idea" });
