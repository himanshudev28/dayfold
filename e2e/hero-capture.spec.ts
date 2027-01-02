import type { Locator, Page } from "@playwright/test";
import { twoTabs } from "../tests/helpers/twoTabs";
import { expect, open, saved, settle, test } from "./helpers";

const box = (page: Page) => page.locator("#capture-box");
const NOW = new Date(2027, 2, 10, 10, 0);

test("by keyboard: chips, Enter adds all at once, and Undo leaves the data as it was", async ({ page }) => {
  await page.clock.install({ time: NOW });
  await open(page);
  await settle(page);
  const before = await saved(page);

  await box(page).focus();
  await page.keyboard.type("Gym tomorrow at 5pm; chai ₹20; 2 glasses of water; read 5 pages");
  const chips = page.getByRole("list", { name: "What will be added" }).getByRole("listitem");
  await expect(chips).toHaveCount(4);
  await expect(chips.first()).toHaveText("Gym · Calendar · Thu 11 Mar 17:00");
  await page.keyboard.press("Enter");

  const bar = page.getByRole("status").filter({ hasText: "4 added." });
  await expect(bar).toContainText("Gym is on Thu 11 Mar at 17:00.");
  await expect(box(page)).toHaveValue("");
  await settle(page);
  const after = await saved(page);
  expect(after.waterGlasses).toBe(before.waterGlasses + 2);
  expect(after.calendarEvents.length).toBe(before.calendarEvents.length + 1);

  await bar.getByRole("button", { name: "Undo" }).focus();
  await page.clock.fastForward("00:30"); // held while the keyboard is on it
  await expect(bar).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(bar).toHaveCount(0);
  await settle(page);
  const undone = await saved(page);
  for (const key of ["tasks", "laterTasks", "calendarEvents", "expenses", "waterGlasses", "waterLastTime", "xp", "blocks"]) {
    expect(undone[key], key).toEqual(before[key]);
  }
  // Undo keeps the mark of the furthest page counted, put back to where the book was
  const books = (list: { currentPage: number; readTo?: number }[]) =>
    list.map((book) => ({ ...book, readTo: Math.max(book.currentPage, book.readTo ?? 0) }));
  expect(books(undone.books), "books").toEqual(books(before.books));
  expect(undone.extras?.set?.pagesRead ?? {}).toEqual(before.extras?.set?.pagesRead ?? {});
});

test("what needs more stays in the box, Keep as one joins it, Esc clears", async ({ page }) => {
  await open(page);
  await box(page).fill("buy milk today; 20");
  await expect(page.getByRole("button", { name: "Keep as one" })).toBeVisible();
  await box(page).press("Enter");
  await expect(box(page)).toHaveValue("20");
  await expect(page.getByRole("list", { name: "What will be added" })).toContainText("Just a number");

  await box(page).fill("call the bank; book a cab");
  const chips = page.getByRole("list", { name: "What will be added" }).getByRole("listitem");
  await expect(chips).toHaveCount(2);
  await page.getByRole("button", { name: "Keep as one" }).click();
  await expect(chips).toHaveCount(1);
  await box(page).press("Escape");
  await expect(box(page)).toHaveValue("");
  await expect(page.locator(".dl-capture-send")).toHaveCount(0);
});

test("the bar leaves after ten seconds", async ({ page }) => {
  await page.clock.install({ time: NOW });
  await open(page);
  await box(page).fill("buy milk today");
  await box(page).press("Enter");
  const bar = page.getByRole("status").filter({ hasText: "1 added." });
  await expect(bar).toBeVisible();
  await page.clock.fastForward("00:11");
  await expect(bar).toHaveCount(0);
});

test("the example stands still under reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install({ time: NOW });
  await open(page);
  await page.clock.fastForward("00:13");
  await expect(page.locator(".dl-capture-example")).toHaveText("Call Maa tomorrow at 6");
});

for (const dark of [false, true]) {
  test(`on a 390x844 phone${dark ? ", dark," : ""} nothing of the box lies under another control`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    if (dark) {
      await page.getByRole("button", { name: /^Time of day and weather/ }).click();
      await page.getByRole("menuitemradio", { name: "Dark" }).click();
    }
    await box(page).fill("Gym tomorrow at 5pm; 20");
    // It grows into place, so its size is read once it has
    await expect.poll(async () => (await page.locator(".dl-capture-send").boundingBox())!.width).toBeGreaterThanOrEqual(44);
    const rects = [];
    for (const target of [
      box(page),
      page.locator(".dl-capture-send"),
      page.getByRole("button", { name: "Close the day" }),
      page.getByRole("button", { name: "Quick add mobile" }),
      page.getByRole("button", { name: /Notes$/ }).filter({ visible: true }).first(),
    ]) {
      rects.push((await target.boundingBox())!);
    }
    const [field, send, close, plus, notes] = rects;
    expect([close.width, close.height]).toEqual([60, 60]);
    for (const a of [field, send, close]) {
      expect(a.x + a.width).toBeLessThanOrEqual(390);
      for (const b of [plus, notes]) {
        const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
        expect(apart).toBe(true);
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    const chips = await page.locator(".dl-cchip").evaluateAll((els) => els.map((el) => el.scrollWidth - el.clientWidth));
    expect(Math.max(...chips)).toBeLessThanOrEqual(1);
  });
}

for (const typeIn of [0, 1]) {
  test(`with two windows open, Undo in window ${typeIn + 1} takes the add back`, async ({ page, consoleErrors }) => {
    await open(page);
    const windows = await twoTabs(page, consoleErrors);
    const here = windows[typeIn];
    await here.bringToFront();
    await settle(here);
    const before = await saved(here);

    await box(here).fill("zzz buy milk today; zzz chai ₹20");
    await box(here).press("Enter");
    const bar = here.getByRole("status").filter({ hasText: "2 added." });
    await expect(bar).toBeVisible();
    await settle(here);
    await bar.getByRole("button", { name: "Undo" }).click();
    await settle(here);

    const undone = await saved(here);
    expect(undone.tasks).toEqual(before.tasks);
    expect(undone.expenses).toEqual(before.expenses);
    for (const w of windows) await expect(w.getByText(/zzz/)).toHaveCount(0);
  });
}

test("a click into the box while the scene menu is open keeps the focus there", async ({ page }) => {
  await open(page);
  const pill = page.getByRole("button", { name: /^Time of day and weather/ });
  await pill.click();
  await box(page).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(box(page)).toBeFocused();

  // A click on nothing in particular still hands focus back to the pill
  await pill.click();
  await page.locator(".dl-hero h1").click({ position: { x: 10, y: 30 } });
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(pill).toBeFocused();
});

for (const [width, height] of [[375, 667], [360, 640]]) {
  test(`on a ${width}x${height} phone the floating buttons leave Close the day and the box clear`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    await box(page).fill("buy milk today");
    await settle(page);
    const rect = async (l: Locator) => (await l.boundingBox())!;
    const plus = await rect(page.getByRole("button", { name: "Quick add mobile" }));
    const notes = await rect(page.getByRole("button", { name: /Notes$/ }).filter({ visible: true }).first());
    for (const target of [box(page), page.locator(".dl-capture-send"), page.getByRole("button", { name: "Close the day" })]) {
      const a = await rect(target);
      for (const b of [plus, notes]) {
        const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
        expect(apart, `${Math.round(a.y + a.height)} vs ${Math.round(b.y)}`).toBe(true);
      }
    }
  });
}
