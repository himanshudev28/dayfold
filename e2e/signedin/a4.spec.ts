/* Health as a real account: nothing built in, and an exercise of one's own from add to Undo. */
import type { Page } from "@playwright/test";
import { toKey } from "../../src/lib/dates";
import { createDemo } from "../../src/lib/demo/v1";
import { createEmptyState } from "../../src/lib/seed";
import type { PlannerState } from "../../src/lib/types";
import { expect, test } from "../helpers";
import { openAccount, savedAccount } from "../signedin-helpers";

/** An account that still holds the five starters nobody ever ticked. */
function account(theme: PlannerState["theme"] = "light"): PlannerState {
  const today = toKey(new Date());
  const exercises = createDemo(today).exercises.map((e) => ({ ...e, sets: e.sets.map(() => false) }));
  return { ...createEmptyState(today), exercises, theme };
}

const main = (page: Page) => page.locator("main");
const meals = (page: Page) => main(page).locator(".dl-card").filter({ hasText: "Meal ideas" });

for (const [name, theme, viewport] of [
  ["light", "light", { width: 1440, height: 900 }],
  ["dark", "dark", { width: 1440, height: 900 }],
  ["on a phone", "light", { width: 390, height: 844 }],
] as const) {
  test.describe(name, () => {
    // A touch screen, so that the coarse-pointer sizes apply
    test.use({ viewport, hasTouch: viewport.width < 500 });
    test(`shows an empty account nothing built in, ${name}`, async ({ page }) => {
      await openAccount(page, account(theme), "/#health");

      await expect(main(page).getByText("No routine yet")).toBeVisible();
      await expect(main(page)).not.toContainText(/Push-ups|Dumbbell press|Goblet squat|Upper body|This week's meals/);
      await expect(main(page)).not.toContainText(/23:15|06:45|7h 30m/);
      await expect(main(page).getByText("No night set")).toBeVisible();
      await expect(main(page).getByText("No nights recorded")).toBeVisible();
      await expect(page.locator('[title^="Gym:"]')).toHaveCount(0);
      await expect(meals(page).getByText("No meal ideas yet")).toBeVisible();
      await expect(meals(page).getByRole("button", { name: /^(Lentil soup|Poha)/ })).toHaveCount(0);
      await expect(meals(page)).not.toContainText(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/i);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      // Hidden, not deleted
      expect((await savedAccount(page))?.exercises.map((e) => e.id)).toEqual(["ex1", "ex2", "ex3", "ex4", "ex5"]);

      const add = main(page).getByRole("button", { name: "Add exercise" });
      await add.scrollIntoViewIfNeeded();
      // Polled: a card below the fold is still growing into place when first scrolled to
      if (viewport.width < 500) await expect.poll(async () => (await add.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    });
  });
}

test("adds, edits and deletes an exercise, with Undo", async ({ page }) => {
  await openAccount(page, account(), "/#health");
  const own = async () => (await savedAccount(page))?.exercises.filter((e) => !/^ex\d$/.test(e.id));

  await main(page).getByRole("button", { name: "Add exercise" }).click();
  const form = page.getByRole("dialog", { name: "New exercise" });
  await form.getByLabel("Name").fill("Lunges");
  await form.getByLabel("Reps").fill("12");
  await form.getByRole("button", { name: "Add exercise" }).click();
  await expect(main(page).getByText("3 × 12 reps")).toBeVisible();
  await expect(main(page)).toContainText("0 of 3 sets");
  await main(page).getByRole("button", { name: "Lunges set 1" }).click();
  await expect(main(page)).toContainText("1 of 3 sets");
  // The starters stay hidden: the tick was on one's own
  await expect(main(page)).not.toContainText("Push-ups");

  // By keyboard
  await main(page).getByRole("button", { name: "Edit Lunges" }).focus();
  await page.keyboard.press("Enter");
  const edit = page.getByRole("dialog", { name: "Edit exercise" });
  await expect(edit.getByLabel("Reps")).toHaveValue("12");
  await edit.getByLabel("Sets").selectOption("4");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(main(page).getByText("4 × 12 reps")).toBeVisible();
  await expect.poll(async () => (await own())?.[0]?.sets).toEqual([true, false, false, false]);

  await main(page).getByRole("button", { name: "Edit Lunges" }).click();
  await page.getByRole("button", { name: "Delete exercise" }).click();
  await expect(main(page).getByText("No routine yet")).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).last().click();
  await expect(main(page).getByRole("button", { name: "Edit Lunges" })).toBeVisible();
  await expect.poll(async () => (await own())?.[0]?.sets).toEqual([true, false, false, false]);
});

test("keeps the routine on screen when its only tick is taken back", async ({ page }) => {
  const state = account();
  state.exercises[0].sets[0] = true;
  await openAccount(page, state, "/#health");

  await main(page).getByRole("button", { name: "Push-ups set 1 done" }).click();
  await expect(main(page)).toContainText("0 of 14 sets");
  await expect(main(page).getByRole("button", { name: "Edit Push-ups" })).toHaveAccessibleDescription(/3 × 12 reps/);
});

test("saves a first night only once both times are the person's own", async ({ page }) => {
  await openAccount(page, account(), "/#health");
  const setOn = async () => (await savedAccount(page))?.sleepSetOn;
  const bed = main(page).getByRole("slider", { name: "Bedtime" });
  const wake = main(page).getByRole("slider", { name: "Wake time" });
  const keep = main(page).getByRole("button", { name: "Save these times" });

  await bed.focus();
  await page.keyboard.press("ArrowRight");
  // A second key in the same few milliseconds can still meet the knob from before the first
  await expect(bed).toHaveAttribute("aria-valuenow", String(23 * 60 + 30));
  await page.keyboard.press("ArrowRight");
  await expect(bed).toHaveAttribute("aria-valuetext", "23:45");
  await expect(keep).toBeVisible();
  await expect(main(page).getByText("No night set")).toBeVisible();
  await expect(main(page).getByText("No nights recorded")).toBeVisible();
  expect(await setOn()).toBeUndefined();

  await wake.focus();
  await page.keyboard.press("ArrowRight");
  await expect(main(page).getByText("7h 15m")).toBeVisible();
  await expect.poll(setOn).toBe(toKey(new Date()));
  await expect.poll(async () => (await savedAccount(page))?.sleepBedMin).toBe(23 * 60 + 45);
  await expect(keep).toHaveCount(0);
});

test("saves the times shown when asked to", async ({ page }) => {
  await openAccount(page, account(), "/#health");
  await main(page).getByRole("slider", { name: "Wake time" }).focus();
  await page.keyboard.press("ArrowRight");
  await main(page).getByRole("button", { name: "Save these times" }).click();
  await expect.poll(async () => (await savedAccount(page))?.sleepWakeMin).toBe(7 * 60);
  await expect(main(page).getByText("No night set")).toHaveCount(0);
});
