/* Plans as a real, empty account: a first trip added by keyboard, then deleted and brought back. */
import { addDays, toKey } from "../../src/lib/dates";
import { createEmptyState } from "../../src/lib/seed";
import { expect, test } from "../helpers";
import { openAccount, savedAccount } from "../signedin-helpers";

for (const [name, theme, viewport, reducedMotion] of [
  ["light", "light", { width: 1440, height: 900 }, "no-preference"],
  ["dark, reduced motion", "dark", { width: 1440, height: 900 }, "reduce"],
  ["on a phone", "light", { width: 390, height: 844 }, "no-preference"],
] as const) {
  test.describe(name, () => {
    test.use({ viewport, hasTouch: viewport.width < 500 });

    test(`adds a first trip by keyboard, ${name}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion });
      const today = toKey(new Date());
      await openAccount(page, { ...createEmptyState(today), theme }, "/#plans");
      await page.getByRole("tab", { name: "Trips", exact: true }).press("Enter");
      await expect(page.getByText("No trips planned yet.")).toBeVisible();

      await page.getByRole("button", { name: "Add a trip" }).press("Enter");
      const dialog = page.getByRole("dialog", { name: "New trip" });
      await expect(dialog.getByLabel("Name")).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(dialog.getByRole("alert")).toHaveText("Give it a name first.");
      await page.keyboard.type("Hampi");
      await page.keyboard.press("Tab");
      await page.keyboard.type("Karnataka");
      await dialog.getByLabel("First day").fill(addDays(today, 12));
      await dialog.getByLabel("Nights").fill("3");
      await dialog.getByRole("radio", { name: "Beach" }).focus();
      await page.keyboard.press("ArrowRight");
      await expect(dialog.getByRole("radio", { name: "Hills" })).toBeChecked();
      await dialog.getByLabel("Packing list").fill("Hat\nTorch");
      await dialog.getByRole("button", { name: "Add trip" }).press("Enter");

      await expect(dialog).toHaveCount(0);
      const edit = page.getByRole("button", { name: "Edit Hampi" });
      await expect(edit).toBeFocused();
      await expect(page.getByText("12", { exact: true }).first()).toBeVisible();
      await expect.poll(async () => (await savedAccount(page))?.trips).toMatchObject([
        { title: "Hampi", location: "Karnataka", daysAway: 12, nights: 3, picture: "hills" },
      ]);
      if (viewport.width < 500) {
        for (const target of [edit, page.getByRole("button", { name: "Delete Hampi" })]) {
          expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        }
        // A tab in the banner is drawn 36px tall and takes taps over 44px
        const reach = await page.getByRole("tab", { name: "Review" }).evaluate((tab) => {
          const box = tab.getBoundingClientRect();
          const x = box.x + box.width / 2;
          const mine = (y: number) => document.elementFromPoint(x, y)?.closest('[role="tab"]') === tab;
          const extra = (44 - box.height) / 2;
          return mine(box.top - extra + 1) && mine(box.bottom + extra - 1);
        });
        expect(reach).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      }

      await page.getByRole("button", { name: "Delete Hampi" }).press("Enter");
      await expect(page.getByText("No trips planned yet.")).toBeVisible();
      await expect(page.getByRole("button", { name: "Add a trip" })).toBeFocused();
      // The "Trip added" card leaves before this one arrives
      await expect(page.getByText("Trip deleted", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Undo" }).click();
      await expect(edit).toBeVisible();
      await expect.poll(async () => (await savedAccount(page))?.trips.length).toBe(1);
    });
  });
}
