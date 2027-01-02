import { expect, goTo, open, saved, settle, test } from "./helpers";

/** The first timeline block that can move later, and where it starts. */
async function movableBlock(page: import("@playwright/test").Page) {
  const blocks = (await saved(page)).blocks as { id: string; title: string; startMin: number; durationMin: number }[];
  return blocks.find((b) => b.title === "Deep work: pitch deck") ?? blocks[0];
}
const startOf = async (page: import("@playwright/test").Page, id: string) =>
  (await saved(page)).blocks.find((b: { id: string }) => b.id === id)?.startMin as number;

test("arrow keys move a block and say so", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2027, 2, 10, 8, 0));
  await open(page);
  const block = await movableBlock(page);
  await page.getByRole("button", { name: new RegExp(`^${block.title},`) }).focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => startOf(page, block.id)).toBe(block.startMin + 15);
  await expect(page.getByRole("status").filter({ hasText: "moved to" })).toContainText(block.title);
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => startOf(page, block.id)).toBe(block.startMin);
  // Down and Up change row, and focus stays on the block
  const button = page.getByRole("button", { name: new RegExp(`^${block.title},`) });
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => startOf(page, block.id)).toBe(block.startMin + 360);
  await expect(button).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect.poll(() => startOf(page, block.id)).toBe(block.startMin);
  await expect(button).toBeFocused();
  // Across the edge of a row, a quarter hour at a time
  for (let i = 0; i < 13; i++) await page.keyboard.press("ArrowRight");
  await expect.poll(() => startOf(page, block.id)).toBe(block.startMin + 13 * 15);
  await expect(button).toBeFocused();
});

test("Calendar events move by keyboard and by the date field", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2027, 2, 10, 12, 0));
  await open(page);
  await goTo(page, "Calendar");
  const mine = async () =>
    (await saved(page)).calendarEvents.find((e: { title: string }) => e.title === "Swim lesson");
  // A quiet day, so the new event is not folded into "+N more"
  await page.locator('[data-date="2027-03-16"]').click();
  await page.locator("#cal-add-input").fill("Swim lesson");
  await page.locator("#cal-add-input").press("Enter");
  await expect.poll(async () => (await mine())?.date).toBe("2027-03-16");
  await page.keyboard.press("Escape");

  await page.locator("[data-item]", { hasText: "Swim lesson" }).first().focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => (await mine()).date).toBe("2027-03-17");
  // Focus must follow the event, or the second press does nothing
  await expect(page.locator('[data-date="2027-03-17"] [data-item]', { hasText: "Swim lesson" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect.poll(async () => (await mine()).date).toBe("2027-03-24");

  await page.locator('[data-date="2027-03-24"] [data-item]', { hasText: "Swim lesson" }).click();
  await page.getByRole("dialog").getByLabel("Date of Swim lesson").fill("2027-03-30");
  await page.getByRole("button", { name: "Move", exact: true }).click();
  await expect.poll(async () => (await mine()).date).toBe("2027-03-30");
});

test("a week-plan chip moves by keyboard and by tapping it", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2027, 2, 10, 12, 0)); // a Wednesday
  await open(page);
  await goTo(page, "Plans");
  await page.getByRole("tab", { name: "This week" }).click();
  await page.getByLabel("New plan").fill("Call the bank");
  await page.getByRole("button", { name: "Add plan" }).click();
  const dayOf = async () => {
    const plan = (await saved(page)).weekPlan as Record<string, { t: string }[]>;
    return Object.keys(plan).find((d) => plan[d].some((c) => c.t === "Call the bank"));
  };
  await expect.poll(dayOf).toBe("2027-03-10");
  const chip = page.getByRole("button", { name: /^Call the bank,/ });
  await chip.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(dayOf).toBe("2027-03-11");
  await expect(chip).toBeFocused();
  await page.keyboard.press("ArrowRight"); // a second press, without clicking back in
  await expect.poll(dayOf).toBe("2027-03-12");
  await expect(chip).toBeFocused();
  await chip.click();
  await page.getByLabel("Move Call the bank to").selectOption("2027-03-13");
  await expect.poll(dayOf).toBe("2027-03-13");
});

test("reduced motion stops CSS animations", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  const longest = await page.evaluate(() =>
    Math.max(
      0,
      ...[...document.querySelectorAll("*")].flatMap((el) => {
        const style = getComputedStyle(el);
        return style.animationName === "none" ? [] : style.animationDuration.split(",").map(parseFloat);
      }),
    ),
  );
  expect(longest).toBeLessThanOrEqual(0.001);
});

/** "Deep work: pitch deck" on screen, still, at 08:00. */
async function held(page: import("@playwright/test").Page) {
  await page.clock.setFixedTime(new Date(2027, 2, 10, 8, 0));
  await open(page);
  const block = await movableBlock(page);
  const target = page.getByRole("button", { name: new RegExp(`^${block.title},`) });
  await target.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(1400); // the card's entrance
  const box = (await target.boundingBox())!;
  return { block, target, x: box.x + 20, y: box.y + 20 };
}
const laneOf = async (page: import("@playwright/test").Page, from: number) =>
  (await page.locator(`[data-row="${from}"] [data-lane]`).boundingBox())!;

test("dragging a block with the mouse moves it, Undo puts it back, and a click opens it", async ({ page }) => {
  const { block, target, x, y } = await held(page);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 120, y, { steps: 8 });
  await expect(page.getByTestId("drag-time")).toBeVisible();
  await expect(page.getByTestId("drop-slot")).toBeVisible();
  await page.mouse.up();
  await expect.poll(() => startOf(page, block.id)).toBeGreaterThan(block.startMin);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => startOf(page, block.id)).toBe(block.startMin);
  await target.click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("a block drags to another row, and Escape calls a drag off", async ({ page }) => {
  const { block, x, y } = await held(page);
  const evening = await laneOf(page, 1080);
  const morning = await laneOf(page, 360);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + (evening.y - morning.y), { steps: 8 });
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("drop-slot")).toHaveCount(0);
  await page.mouse.up();
  await settle(page);
  expect(await startOf(page, block.id)).toBe(block.startMin);

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + (evening.y - morning.y), { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => startOf(page, block.id)).toBe(block.startMin + 720);
});

test("near the edge of the page, a drag scrolls it", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 520 });
  const { x, y } = await held(page);
  const scroll = () => page.evaluate(() => document.querySelector("main")!.scrollTop);
  const before = await scroll();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 10, 515, { steps: 6 });
  await expect.poll(scroll).toBeGreaterThan(before + 100);
  await page.keyboard.press("Escape");
  await page.mouse.up();
});

test("Delete takes a block off the day, and Undo brings it back", async ({ page }) => {
  const { block, target } = await held(page);
  await target.focus();
  await page.keyboard.press("Delete");
  await expect(target).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(target).toBeVisible();
  await expect.poll(() => startOf(page, block.id)).toBe(block.startMin);
});

const planned = async (page: import("@playwright/test").Page) =>
  ((await saved(page)).blocks as { id: string }[]).filter((b) => b.id.startsWith("plan-")).length;

test("Plan my day by keyboard, with Undo", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2027, 2, 10, 8, 0));
  await open(page);
  await expect(page.getByText(/^\d+ to plan$/)).toBeVisible();
  await page.getByRole("button", { name: "Plan my day" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "planned." })).toBeVisible();
  await expect.poll(() => planned(page)).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Undo" }).focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => planned(page)).toBe(0);
  await expect(page.getByRole("button", { name: "Plan my day" })).toBeFocused();
});

test("late in the evening there is no room, and the tasks can go to tomorrow", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2027, 2, 10, 22, 0));
  await open(page);
  const open_ = async () => (await saved(page)).tasks.filter((t: { done: boolean }) => !t.done).length;
  const before = await open_();
  await page.getByRole("button", { name: "Plan my day" }).click();
  await expect(page.getByRole("status").filter({ hasText: "No room left today." })).toBeVisible();
  await page.getByRole("button", { name: "Move to tomorrow" }).click();
  await expect.poll(open_).toBe(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(open_).toBe(before);
});

test("a chip is placed from its menu by keyboard", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2027, 2, 10, 8, 0));
  await open(page);
  const chip = page.getByRole("button", { name: /^Place .* at\.\.\.$/ }).first();
  await chip.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(chip).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect.poll(() => planned(page)).toBe(1);
  await expect(page.locator('[data-block^="plan-"]')).toBeFocused();
});

test("browser shortcuts on a focused block leave it alone", async ({ page }) => {
  const { block, target } = await held(page);
  await target.focus();
  for (const key of ["Meta+ArrowLeft", "Control+Backspace", "Alt+ArrowRight", "Meta+ArrowDown"]) {
    await page.keyboard.press(key);
  }
  await settle(page);
  await expect(target).toBeVisible();
  expect(await startOf(page, block.id)).toBe(block.startMin);
});

test("keys do nothing mid-drag, and a block that moves rows mid-drag lets go", async ({ page }) => {
  const { block, target, x, y } = await held(page);
  const evening = await laneOf(page, 1080);
  const morning = await laneOf(page, 360);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + (evening.y - morning.y), { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => startOf(page, block.id)).toBe(block.startMin + 720);
  // Take hold of it where it landed
  await target.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const box = (await target.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 80, box.y + 20, { steps: 5 });
  await expect(page.getByTestId("drop-slot")).toBeVisible();
  await target.focus();
  await page.keyboard.press("Delete");
  await page.keyboard.press("ArrowUp");
  await settle(page);
  expect(await startOf(page, block.id)).toBe(block.startMin + 720);
  // The toast's Undo, mid-drag, draws the block anew in the morning row (as a sync could)
  await page.getByRole("button", { name: "Undo" }).focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => startOf(page, block.id)).toBe(block.startMin);
  await expect(page.getByTestId("drop-slot")).toHaveCount(0);
  await page.mouse.up();
  await target.click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("Running late by keyboard: untick one, apply, Undo", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2027, 2, 10, 8, 0));
  await open(page);
  const starts = async () =>
    Object.fromEntries((await saved(page)).blocks.map((b: { title: string; startMin: number }) => [b.title, b.startMin]));
  const before = await starts();
  await page.getByRole("button", { name: "Running late" }).focus();
  await page.keyboard.press("Enter");
  const panel = page.getByRole("group", { name: "Running late" });
  await expect(panel.getByRole("radio", { name: "15m" })).toBeFocused();
  await page.keyboard.press("ArrowRight"); // 30 minutes
  await panel.getByRole("checkbox", { name: /Yoga/ }).focus();
  await page.keyboard.press("Space");
  await panel.getByRole("button", { name: /^Move \d+ later$/ }).focus();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await starts())["Deep work: pitch deck"]).toBe(before["Deep work: pitch deck"] + 30);
  expect((await starts())["Yoga"]).toBe(before["Yoga"]);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(starts).toEqual(before);
});

test("a chip drags onto a row, and one let go outside the rows stays a chip", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2027, 2, 10, 8, 0));
  await open(page);
  const chip = page.locator("[data-chip]").first();
  await chip.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(1400); // the card's entrance
  const lift = async () => {
    const box = (await chip.boundingBox())!;
    await page.mouse.move(box.x + 30, box.y + box.height / 2);
    await page.mouse.down();
  };
  await lift();
  await page.mouse.move(5, 5, { steps: 5 });
  await page.mouse.up();
  await settle(page);
  expect(await planned(page)).toBe(0);

  await lift();
  const evening = await laneOf(page, 1080);
  await page.mouse.move(evening.x + evening.width * 0.7, evening.y + 30, { steps: 10 });
  await expect(page.getByTestId("drop-slot")).toBeVisible();
  await page.mouse.up();
  await expect.poll(() => planned(page)).toBe(1);
});

test("a leftover placed by hand stays today, and one Undo takes back the rest", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2027, 2, 10, 20, 0));
  await open(page);
  const tasks = async () => ((await saved(page)).tasks as { done: boolean }[]).filter((t) => !t.done).length;
  const before = await tasks();
  await page.getByRole("button", { name: "Plan my day" }).click();
  await expect(page.getByRole("status").filter({ hasText: /planned\. No room for/ })).toBeVisible();
  await expect.poll(() => planned(page)).toBeGreaterThan(0);
  const auto = await planned(page);
  await page.getByRole("button", { name: /^Place .* at\.\.\.$/ }).first().click();
  await page.getByRole("menuitem").first().click();
  await expect.poll(() => planned(page)).toBe(auto + 1);
  await page.getByRole("button", { name: "Move to tomorrow" }).click();
  await expect(page.getByRole("status").filter({ hasText: /planned\. \d+ moved to tomorrow/ })).toBeVisible();
  expect(await planned(page)).toBe(auto + 1);
  // The result line's Undo, not the toast's
  await page.locator(".dl-result").getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => planned(page)).toBe(1);
  await expect.poll(tasks).toBe(before);
});
