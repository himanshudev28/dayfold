import { expect, goTo, open, saved, test } from "./helpers";

/** The first timeline block that can move later, and where it starts. */
async function movableBlock(page: import("@playwright/test").Page) {
  const blocks = (await saved(page)).blocks as { id: string; title: string; startMin: number; durationMin: number }[];
  return blocks.find((b) => b.title === "Deep work: pitch deck") ?? blocks[0];
}
const startOf = async (page: import("@playwright/test").Page, id: string) =>
  (await saved(page)).blocks.find((b: { id: string }) => b.id === id).startMin as number;

test("arrow keys move a timeline block and say so", async ({ page }) => {
  await open(page);
  const block = await movableBlock(page);
  await page.getByRole("button", { name: new RegExp(`^${block.title},`) }).focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => startOf(page, block.id)).toBe(block.startMin + 15);
  await expect(page.getByRole("status").filter({ hasText: "moved to" })).toContainText(block.title);
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => startOf(page, block.id)).toBe(block.startMin);
});

test("Calendar events move by keyboard and by the date button", async ({ page }) => {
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

  await page.locator("[data-item]", { hasText: "Swim lesson" }).first().focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => (await mine()).date).toBe("2027-03-17");
  // Focus must follow the event, or the second press does nothing
  await expect(page.locator('[data-date="2027-03-17"] [data-item]', { hasText: "Swim lesson" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect.poll(async () => (await mine()).date).toBe("2027-03-24");

  await page.getByRole("button", { name: "Move Swim lesson to another day" }).click();
  await page.getByLabel("New date for Swim lesson").fill("2027-03-30");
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

test("dragging a block with the mouse still moves it, and a click opens it", async ({ page }) => {
  await open(page);
  const block = await movableBlock(page);
  const target = page.getByRole("button", { name: new RegExp(`^${block.title},`) });
  await target.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
  await page.waitForTimeout(700); // the card's entrance
  const box = (await target.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 140, box.y + 20, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => startOf(page, block.id)).toBeGreaterThan(block.startMin);
  await target.click();
  await expect(page.getByRole("dialog")).toBeVisible();
});
