import type { Page } from "@playwright/test";
import { expect, open, test } from "./helpers";

const block = (page: Page, title: string) => page.getByRole("button", { name: new RegExp(`^${title},`) });
const band = (page: Page, from: number) => page.locator(`[data-row="${from * 60}"]`);

test("what is over fades, and keeps fading as the minutes pass", async ({ page }) => {
  await page.clock.install({ time: new Date(2027, 2, 10, 11, 59) });
  await open(page);
  const fill = (title: string) => block(page, title).locator(".dl-block-fill");
  const text = (title: string) => block(page, title).locator(".dl-block-text p").first();

  await expect(fill("Morning run")).toHaveCSS("opacity", "0.55");
  await expect(fill("Lunch with Ananya")).toHaveCSS("opacity", "1"); // starts 13:00
  // Light mode: dark text on the faded block, white on the others
  await expect(text("Morning run")).toHaveCSS("color", "rgb(14, 21, 48)");
  await expect(text("Lunch with Ananya")).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(band(page, 6)).not.toHaveAttribute("data-over");
  await expect(band(page, 18)).toContainText("free");

  await page.clock.fastForward("02:02:00"); // 14:01, lunch has just ended and so has the morning
  await expect(fill("Lunch with Ananya")).toHaveCSS("opacity", "0.55");
  await expect(fill("Yoga")).toHaveCSS("opacity", "1");
  await expect(band(page, 6)).toHaveAttribute("data-over", "true");
  await expect(band(page, 6)).toContainText("done");
  await expect(band(page, 12)).not.toHaveAttribute("data-over");
});

// The row holding the now line, and the minute its bar stands at
const nowPlace = (page: Page) =>
  page.evaluate(() => {
    const row = document.querySelector('[data-testid="now-line"]')!.closest<HTMLElement>("[data-row]")!;
    const lane = row.querySelector("[data-lane]")!.getBoundingClientRect();
    const bar = document.querySelector('[data-testid="now-bar"]')!.getBoundingClientRect();
    const pill = document.querySelector('[data-testid="now-line"] > span')!.getBoundingClientRect();
    const from = Number(row.dataset.row);
    return {
      from,
      minute: from + ((bar.left + bar.width / 2 - lane.left) / lane.width) * 360,
      pillInLane: pill.left >= lane.left - 1 && pill.right <= lane.right + 1,
    };
  });

for (const [hour, minute] of [[6, 0], [9, 54], [12, 30], [18, 30], [22, 23], [23, 59]]) {
  const label = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  test(`at ${label} the now line is on its row`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(2027, 2, 10, hour, minute));
    await open(page);
    await expect(page.getByTestId("now-line")).toContainText(label);
    const place = await nowPlace(page);
    expect(place.from).toBe((hour >= 18 ? 18 : hour >= 12 ? 12 : 6) * 60);
    expect(Math.abs(place.minute - (hour * 60 + minute))).toBeLessThan(2);
    expect(place.pillInLane).toBe(true);
  });
}

test("in the evening the mood and the week move up, and not before", async ({ page }) => {
  await page.clock.install({ time: new Date(2027, 2, 10, 17, 59) });
  await open(page);
  const moodBelowList = () =>
    page.evaluate(() => {
      const mood = document.querySelector('[data-testid="mood-card"]')!;
      const habits = [...document.querySelectorAll("h2, h3")].find((h) => /habit/i.test(h.textContent ?? ""))!;
      return Boolean(habits.compareDocumentPosition(mood) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
  expect(await moodBelowList()).toBe(true);
  await page.clock.fastForward("00:02:00");
  await expect.poll(moodBelowList).toBe(false);
});
