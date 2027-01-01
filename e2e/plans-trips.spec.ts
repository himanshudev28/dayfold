/* Plans in the demo: editing a trip, and a goal that follows a savings jar. */
import { expect, open, saved, settle, test } from "./helpers";

test("edits a demo trip, and Undo puts it back", async ({ page }) => {
  await open(page);
  await page.goto("/#plans");
  await page.getByRole("tab", { name: "Trips", exact: true }).click();
  await page.getByRole("button", { name: "Edit Goa trip" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit trip" });
  await expect(dialog.getByRole("radio", { name: "Beach" })).toBeChecked();
  await expect(dialog.getByLabel("Nights")).toHaveValue("7");
  await dialog.getByLabel("Name").fill("Gokarna trip");
  await dialog.getByText("City", { exact: true }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("button", { name: "Edit Gokarna trip" })).toBeVisible();
  await expect.poll(async () => (await saved(page)).trips[0]).toMatchObject({ title: "Gokarna trip", picture: "city", dates: expect.stringMatching(/20\d\d$/) });
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Edit Goa trip" })).toBeVisible();
  await settle(page);
  expect((await saved(page)).trips[0].title).toBe("Goa trip");
});

test("links a goal to a savings jar and shows how full it is", async ({ page }) => {
  await open(page);
  await page.goto("/#plans");
  await page.getByRole("button", { name: "Open", exact: true }).click();
  const drawer = page.getByRole("dialog");
  const select = drawer.getByLabel("Savings goal");
  await expect(select).toHaveValue("");
  const jar = (await saved(page)).savingsJars[0];
  await select.selectOption(jar.id);
  await expect(drawer.getByRole("progressbar", { name: new RegExp(jar.name) })).toBeVisible();
  await expect.poll(async () => (await saved(page)).goals[0].jarId).toBe(jar.id);
  await select.selectOption("");
  await expect(drawer.getByRole("progressbar")).toHaveCount(0);
});
