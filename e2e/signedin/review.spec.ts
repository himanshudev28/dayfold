import { expect, test } from "../helpers";
import { pressOn, startReview, tabTo } from "../review-keys";
import { openAccount, savedAccount } from "../signedin-helpers";
import { toKey, weekStart } from "../../src/lib/dates";
import { createEmptyState } from "../../src/lib/seed";

test("an empty account's review has nothing made up, and only what is written is saved", async ({ page }) => {
  await openAccount(page, undefined, "/#plans");
  const dialog = await startReview(page);
  const next = dialog.getByRole("button", { name: "Next", exact: true });
  await pressOn(page, next);
  await expect(dialog.getByText("No habits yet. Add one on Today.")).toBeVisible();
  await pressOn(page, next);
  await expect(dialog.getByText("No moods recorded this week yet.")).toBeVisible();
  await expect(dialog.getByText(/good things/)).toHaveCount(0);
  await expect(dialog.getByText(/^Last week:/)).toHaveCount(0);
  await pressOn(page, next);
  await expect(dialog.getByText("No goals yet.", { exact: false })).toBeVisible();
  await pressOn(page, next);
  await expect(dialog.getByRole("heading", { name: "Suggestions" })).toHaveCount(0);
  await tabTo(page, dialog.getByLabel("Priority 1", { exact: true }));
  await page.keyboard.type("Read a chapter");
  await pressOn(page, dialog.getByRole("button", { name: "Finish review" }));
  await expect(dialog.getByText("Your priority is starred for Monday.")).toBeVisible();
  await expect.poll(async () => (await savedAccount(page))!.laterTasks.map((t) => t.title)).toEqual(["Read a chapter"]);
  expect(Object.values((await savedAccount(page))!.weeklyReviews)).toEqual([
    { priorities: ["Read a chapter", "", ""], nextFocus: "Read a chapter", tasked: ["Read a chapter", "", ""] },
  ]);
});

test("an old one-line focus shown in the first slot is added when the review is finished", async ({ page }) => {
  const today = toKey(new Date());
  const state = createEmptyState(today);
  state.weeklyReviews = { [weekStart(today)]: { highlight: "", nextFocus: "Sleep early" } };
  await openAccount(page, state, "/#plans");
  const dialog = await startReview(page);
  await pressOn(page, dialog.getByRole("button", { name: "Next week", exact: true }));
  await expect(dialog.getByLabel("Priority 1", { exact: true })).toHaveValue("Sleep early");
  await pressOn(page, dialog.getByRole("button", { name: "Finish review" }));
  await expect(dialog.getByText("Your priority is starred for Monday.")).toBeVisible();
  await expect.poll(async () => (await savedAccount(page))!.laterTasks.map((t) => t.title)).toEqual(["Sleep early"]);
});
