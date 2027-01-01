import { expect, goTo, open, saved, test } from "./helpers";
import type { Page } from "@playwright/test";

const NOW = new Date(2027, 2, 10, 12, 0); // a Wednesday

async function start(page: Page) {
  await page.clock.setFixedTime(NOW);
  await open(page);
  await goTo(page, "Calendar");
}
const find = async (page: Page, title: string) =>
  (await saved(page)).calendarEvents.filter((e: { title: string }) => e.title === title);
const drawer = (page: Page, name: string) => page.getByRole("dialog", { name });

test("the day drawer adds, unfolds and removes an event, and Escape returns focus", async ({ page }) => {
  await start(page);
  const cell = page.locator('[data-date="2027-03-16"]');
  await cell.focus();
  await page.keyboard.press("Enter");
  const day = drawer(page, "Tuesday 16 March");
  await day.getByLabel("New event title").fill("Swim lesson");
  await day.getByLabel("New event title").press("Enter");
  await expect.poll(async () => (await find(page, "Swim lesson")).length).toBe(1);

  await day.getByRole("button", { name: "Swim lesson", exact: true }).click();
  await day.getByLabel("Time of Swim lesson").selectOption("10:15");
  await expect.poll(async () => (await find(page, "Swim lesson"))[0].time).toBe("10:15");

  // The row stays unfolded after a change
  await day.getByRole("checkbox", { name: "Every week", exact: true }).check();
  await expect.poll(async () => (await find(page, "Swim lesson")).length).toBe(27);
  await expect(page.getByText("Repeats every week", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(async () => (await find(page, "Swim lesson")).length).toBe(1);

  await day.getByRole("button", { name: "Delete Swim lesson" }).click();
  await expect.poll(async () => (await find(page, "Swim lesson")).length).toBe(0);
  await expect(page.getByText("Event deleted", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toHaveCount(1);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(async () => (await find(page, "Swim lesson")).length).toBe(1);

  await page.keyboard.press("Escape");
  await expect(day).toHaveCount(0);
  await expect(cell).toBeFocused();
});

test("a week event moves by keyboard and by dragging, with Undo", async ({ page }) => {
  await start(page);
  await page.locator('[data-date="2027-03-10"]').click();
  const day = drawer(page, "Wednesday 10 March");
  await day.getByLabel("New event title").fill("Review");
  await day.getByLabel("Time", { exact: true }).selectOption("14:00");
  await day.getByLabel("New event title").press("Enter");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "week", exact: true }).click();
  const where = async () => (await find(page, "Review")).map((e: { date: string; time: string }) => `${e.date} ${e.time}`)[0];

  const block = page.locator('[data-week-col] [role="button"][title="14:00 Review"], [data-week-col] [role="button"][title$=" Review"][data-item^="event-"]');
  await block.focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowRight");
  await expect.poll(where).toBe("2027-03-11 14:30");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(where).toBe("2027-03-10 14:00");

  await block.scrollIntoViewIfNeeded();
  const from = (await block.boundingBox())!;
  const to = (await page.locator('[data-week-col="2027-03-12"]').boundingBox())!;
  await page.mouse.move(from.x + 10, from.y + 8);
  await page.mouse.down();
  await page.mouse.move(to.x + 10, from.y + 8 + 46, { steps: 6 });
  await expect(page.locator("[data-drag-preview]")).toContainText("15:00");
  await page.mouse.up();
  await expect.poll(where).toBe("2027-03-12 15:00");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Escape puts a held event back
  const now = (await block.boundingBox())!;
  await page.mouse.move(now.x + 10, now.y + 8);
  await page.mouse.down();
  await page.mouse.move(now.x + 10, now.y + 100, { steps: 4 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page.locator("[data-drag-preview]")).toHaveCount(0);
  expect(await where()).toBe("2027-03-12 15:00");
});

test("a calendar file is previewed, added once and undone", async ({ page }) => {
  await start(page);
  const ics = [
    "BEGIN:VCALENDAR",
    "BEGIN:VEVENT",
    "UID:1",
    "DTSTART:20270318T093000",
    "SUMMARY:Passport appointment",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:2",
    "DTSTART;VALUE=DATE:20270319",
    "STATUS:CANCELLED",
    "SUMMARY:Gone",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const choose = async () => {
    await page.getByRole("button", { name: "More calendar actions" }).click();
    await page.getByRole("menuitem", { name: "Bring in a calendar file" }).click();
    await page.getByLabel("Calendar file", { exact: true }).setInputFiles({ name: "a.ics", mimeType: "text/calendar", buffer: Buffer.from(ics) });
  };
  const sheet = drawer(page, "Bring in a calendar file");
  await choose();
  await expect(sheet.getByRole("status")).toContainText("1 to add, 1 skipped");
  expect(await find(page, "Passport appointment")).toHaveLength(0);
  await sheet.getByRole("button", { name: "Add 1 event" }).click();
  await expect.poll(async () => (await find(page, "Passport appointment")).length).toBe(1);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(async () => (await find(page, "Passport appointment")).length).toBe(0);
  await choose();
  await sheet.getByRole("button", { name: "Add 1 event" }).click();
  await choose();
  await expect(sheet.getByRole("button", { name: "Nothing new to add" })).toBeDisabled();
});

test("coming up and needs a date open their lists, and a category can be hidden", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: "Open needs a date" }).click({ position: { x: 24, y: 24 } });
  const undated = drawer(page, "Needs a date");
  const first: string = (await saved(page)).unscheduled[0];
  // The day picked on the calendar is ready in the field
  await expect(undated.getByLabel(`Pick a day for ${first}`)).toHaveValue("2027-03-10");
  await undated.getByLabel(`Pick a day for ${first}`).fill("2027-03-20");
  await undated.getByLabel(`Pick a day for ${first}`).press("Enter");
  await expect.poll(async () => (await find(page, first))[0]?.date).toBe("2027-03-20");
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Open coming up" }).click();
  await drawer(page, "Coming up").getByRole("button", { name: new RegExp(first) }).click();
  await expect(drawer(page, "Saturday 20 March")).toBeVisible();
  await page.keyboard.press("Escape");

  const work = page.getByRole("group", { name: "Categories shown" }).getByRole("button", { name: /^Work/ });
  await work.click();
  await expect(work).toHaveAttribute("aria-pressed", "false");
});

test("the quick add window can make a weekly event", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: "Add to 16 March" }).click();
  const popover = drawer(page, "Add to Tuesday 16 March");
  await popover.getByLabel("New event title").fill("Choir");
  await popover.getByRole("checkbox", { name: "Every week, for 26 weeks" }).check();
  await popover.getByRole("button", { name: "Add event" }).click();
  await expect.poll(async () => (await find(page, "Choir")).length).toBe(27);
});

test("resizing a week event does not open the day", async ({ page }) => {
  await start(page);
  await page.locator('[data-date="2027-03-10"]').click();
  const day = drawer(page, "Wednesday 10 March");
  await day.getByLabel("New event title").fill("Review");
  await day.getByLabel("Time", { exact: true }).selectOption("14:00");
  await day.getByLabel("New event title").press("Enter");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "week", exact: true }).click();

  const grip = page.locator('[role="button"][title="14:00 Review"] [data-resize]');
  await grip.scrollIntoViewIfNeeded();
  const box = (await grip.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 4);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 50, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await find(page, "Review"))[0].durationMin).toBeGreaterThan(60);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test.describe("on a phone, dark, with less motion", () => {
  test.use({ viewport: { width: 390, height: 844 }, colorScheme: "dark", reducedMotion: "reduce", hasTouch: true });

  test("the day drawer fills the screen and keeps the keyboard through changes", async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await open(page);
    const nav = page.getByRole("navigation", { name: "Mobile navigation" });
    const tab = nav.getByRole("button", { name: "Calendar" });
    if (!(await tab.isVisible())) {
      await nav.getByRole("button", { name: "More" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Calendar" }).click();
    } else await tab.click();
    await page.locator('[data-date="2027-03-16"]').click();
    const day = drawer(page, "Tuesday 16 March");
    await expect.poll(async () => Math.round((await day.boundingBox())!.width)).toBe(390);
    await day.getByLabel("New event title").fill("Swim lesson");
    await day.getByLabel("New event title").press("Enter");
    await day.getByRole("button", { name: "Swim lesson", exact: true }).click();

    const time = day.getByLabel("Time of Swim lesson");
    await time.focus();
    await time.selectOption("16:15");
    await expect.poll(async () => (await find(page, "Swim lesson"))[0]?.time).toBe("16:15");
    await expect(time).toBeFocused();

    // The pop-up's Undo is in the drawer's Tab cycle
    const undo = day.getByRole("button", { name: /^Undo:/ });
    for (let i = 0; i < 30 && !(await undo.evaluate((el) => el === document.activeElement)); i++)
      await page.keyboard.press("Tab");
    await expect(undo).toBeFocused();
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await find(page, "Swim lesson"))[0]?.time).toBeUndefined();
    await expect(time).toHaveValue("All day");

    const date = day.getByLabel("Date of Swim lesson");
    await date.fill("2027-03-18");
    await date.press("Enter");
    const moved = drawer(page, "Thursday 18 March");
    await expect(moved.getByLabel("Date of Swim lesson")).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.screenshot({ path: "/private/tmp/claude-501/s/102077782302/scratchpad/r2/S1-calendar/phone-dark.png" });
  });
});

test("a large calendar file gives the rest when chosen again", async ({ page }) => {
  await start(page);
  const events = Array.from({ length: 700 }, (_, i) =>
    ["BEGIN:VEVENT", `UID:${i}`, "DTSTART;VALUE=DATE:20270401", `SUMMARY:Bulk ${i}`, "END:VEVENT"].join("\r\n"),
  );
  const ics = ["BEGIN:VCALENDAR", ...events, "END:VCALENDAR"].join("\r\n");
  const choose = async () => {
    await page.getByRole("button", { name: "More calendar actions" }).click();
    await page.getByRole("menuitem", { name: "Bring in a calendar file" }).click();
    await page.getByLabel("Calendar file", { exact: true }).setInputFiles({ name: "b.ics", mimeType: "text/calendar", buffer: Buffer.from(ics) });
  };
  const sheet = drawer(page, "Bring in a calendar file");
  await choose();
  await sheet.getByRole("button", { name: "Add 500 events" }).click();
  await choose();
  await expect(sheet.getByRole("button", { name: "Add 200 events" })).toBeEnabled();
});
