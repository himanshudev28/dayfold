import { expect, open, saved, test } from "./helpers";
import { pressOn, startReview, tabTo } from "./review-keys";

test("the demo's review is done by keyboard, and its three become Monday's tasks", async ({ page }) => {
  await open(page);
  await page.goto("/#plans");
  const dialog = await startReview(page);
  const heading = (name: string | RegExp) => dialog.getByRole("heading", { level: 2, name });
  const next = dialog.getByRole("button", { name: "Next", exact: true });
  const before = await saved(page);

  await expect(heading("Your week in numbers")).toBeFocused();
  await pressOn(page, next);
  await expect(heading("Habits")).toBeFocused();
  await pressOn(page, next);
  await expect(heading("Highlights")).toBeFocused();
  await expect(dialog.getByRole("img", { name: /mood/i })).toBeVisible();
  await tabTo(page, dialog.getByLabel("What went well?"));
  await page.keyboard.type("Ran far");
  await tabTo(page, dialog.getByLabel("What will you change?"));
  await page.keyboard.type("Sleep sooner");
  await pressOn(page, next);

  await expect(heading("Goals")).toBeFocused();
  const put = dialog.getByRole("button", { name: /^Next week: / }).first();
  const milestone = (await put.getAttribute("aria-label"))!.replace("Next week: ", "");
  await pressOn(page, put, "Space");
  await expect(put).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.getByText("Kept open. It is suggested for next week.")).toBeVisible();
  const doneIt = dialog.getByRole("button", { name: /^Done it: / }).nth(1);
  const ticked = (await doneIt.getAttribute("aria-label"))!.replace("Done it: ", "");
  await pressOn(page, doneIt);
  await expect
    .poll(async () => (await saved(page)).goals.flatMap((g: { milestones: { text: string; done: boolean }[] }) => g.milestones).find((m: { text: string }) => m.text === ticked).done)
    .toBe(true);
  await pressOn(page, next);

  await expect(heading("Plan next week")).toBeFocused();
  // The put-off milestone is the first suggestion
  await pressOn(page, dialog.getByRole("button", { name: milestone }).first());
  await expect(dialog.getByLabel("Priority 1", { exact: true })).toHaveValue(milestone);
  // The picked chip is gone, and the keyboard is still inside the dialog
  await expect(dialog.locator(":focus")).toHaveCount(1);
  await tabTo(page, dialog.getByLabel("Priority 2", { exact: true }));
  await page.keyboard.type("Water the balcony");
  await tabTo(page, dialog.getByLabel("Priority 3", { exact: true }));
  await page.keyboard.type("Call the bank");
  await pressOn(page, dialog.getByRole("button", { name: "Steady", exact: true }), "Space");
  await pressOn(page, dialog.getByRole("button", { name: "Finish review" }));

  await expect(heading(/wrapped\.$/)).toBeFocused();
  await expect(dialog.getByText("Your three are starred for Monday.")).toBeVisible();
  await expect(dialog.getByText("Next week is")).toBeVisible();
  const added = () => saved(page).then((s) => s.laterTasks.filter((t: { id: string }) => t.id.startsWith("review-")));
  await expect.poll(async () => (await added()).length).toBe(3);
  expect((await added()).every((t: { starred: boolean }) => t.starred)).toBe(true);
  const review = Object.values((await saved(page)).weeklyReviews)[0];
  expect(review).toMatchObject({ highlight: "Ran far", willChange: "Sleep sooner", word: "Steady" });

  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(async () => (await added()).length).toBe(0);
  expect((await saved(page)).tasks).toHaveLength(before.tasks.length);
});

test("Escape asks before typed words are thrown away", async ({ page }) => {
  await open(page);
  await page.goto("/#plans");
  const dialog = await startReview(page);
  await pressOn(page, dialog.getByRole("button", { name: "Next week", exact: true }));
  await tabTo(page, dialog.getByLabel("Priority 1", { exact: true }));
  await page.keyboard.type("Half a thought");
  await page.keyboard.press("Escape");
  await expect(dialog.getByText("Discard what you typed?")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Keep writing" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog.getByLabel("Priority 1", { exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await pressOn(page, dialog.getByRole("button", { name: "Discard" }));
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await saved(page)).weeklyReviews).toEqual({});
  // Nothing typed: Escape just closes
  await pressOn(page, page.getByRole("button", { name: /^(Start|Edit) review$/ }));
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("a priority corrected after a reload renames its Monday task instead of adding another", async ({ page }) => {
  await open(page);
  await page.goto("/#plans");
  const write = async (text: string) => {
    // The view loads on its own; on a busy machine that takes longer than a step does
    await expect(page.getByRole("tab", { name: "Review", exact: true })).toBeVisible({ timeout: 60_000 });
    const dialog = await startReview(page);
    await pressOn(page, dialog.getByRole("button", { name: "Next week", exact: true }));
    await tabTo(page, dialog.getByLabel("Priority 1", { exact: true }));
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type(text);
    await pressOn(page, dialog.getByRole("button", { name: "Finish review" }));
    await expect(dialog.getByRole("heading", { level: 2, name: /wrapped\.$/ })).toBeVisible();
  };
  const titles = async () =>
    (await saved(page)).laterTasks.filter((t: { id: string }) => t.id.startsWith("review-")).map((t: { title: string }) => t.title);
  await write("Draft dekc");
  await expect.poll(titles).toEqual(["Draft dekc"]);
  await page.reload();
  await write("Draft deck");
  await expect.poll(titles).toEqual(["Draft deck"]);
});
