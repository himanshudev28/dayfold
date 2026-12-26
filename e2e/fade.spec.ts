import type { Page } from "@playwright/test";
import { expect, open, settle, test } from "./helpers";

test("what is over fades, and keeps fading as the minutes pass", async ({ page }) => {
  await page.clock.install({ time: new Date(2027, 2, 10, 12, 30) });
  await open(page);
  const block = (title: string) => page.getByRole("button", { name: new RegExp(`^${title},`) });
  const fill = (title: string) => block(title).locator(".dl-block-fill");
  const text = (title: string) => block(title).locator(".dl-block-text p").first();
  const bar = (hour: number) => page.locator(`[data-hour="${hour}"] > div > div`);

  await expect(fill("Design review")).toHaveCSS("opacity", "0.55"); // ended 12:15
  await expect(fill("Lunch with Ana")).toHaveCSS("opacity", "1"); // starts 13:00
  // Light mode: dark text on the faded block, white on the others
  await expect(text("Design review")).toHaveCSS("color", "rgb(14, 21, 48)");
  await expect(text("Lunch with Ana")).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(bar(11)).toHaveCSS("opacity", "0.45");
  await expect(bar(12)).toHaveCSS("opacity", "1");
  await expect(bar(13)).toHaveCSS("opacity", "0.85");

  await page.clock.fastForward("01:31:00"); // 14:01, lunch has just ended
  await expect(fill("Lunch with Ana")).toHaveCSS("opacity", "0.55");
  await expect(fill("Yoga")).toHaveCSS("opacity", "1");
  await expect(bar(13)).toHaveCSS("opacity", "0.45");
  await expect(bar(14)).toHaveCSS("opacity", "1");
});

// Where the now line is, against the hour it should be at and the edges of the scroller
const nowPlace = (page: Page) =>
  page.evaluate(() => {
    const scroller = document.querySelector('[data-testid="day-scroller"]') as HTMLElement;
    const track = scroller.firstElementChild as HTMLElement;
    const x = (id: string) => {
      const r = document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect();
      return r.left + r.width / 2;
    };
    const view = scroller.getBoundingClientRect();
    return {
      minute: ((x("now-bar") - track.getBoundingClientRect().left) / track.offsetWidth) * 18 * 60 + 6 * 60,
      inView: x("now-bar") > view.left && x("now-bar") < view.right,
      pillInTrack: (() => {
        const pill = document.querySelector('[data-testid="now-line"] > span')!.getBoundingClientRect();
        const t = track.getBoundingClientRect();
        return pill.left >= t.left - 1 && pill.right <= t.right + 1;
      })(),
      scrollLeft: scroller.scrollLeft,
    };
  });

for (const [hour, minute] of [[6, 0], [9, 54], [12, 30], [18, 30], [22, 23], [23, 59]]) {
  const label = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  test(`at ${label} the timeline opens with the now line in view`, async ({ page }) => {
    await page.clock.install({ time: new Date(2027, 2, 10, hour, minute) });
    await open(page);
    await expect(page.getByTestId("now-line")).toContainText(label);
    await expect.poll(async () => (await nowPlace(page)).inView).toBe(true);
    const place = await nowPlace(page);
    expect(Math.abs(place.minute - (hour * 60 + minute))).toBeLessThan(2);
    expect(place.pillInTrack).toBe(true);
  });
}

test("the timeline follows now until the visitor scrolls it", async ({ page }) => {
  await page.clock.install({ time: new Date(2027, 2, 10, 12, 30) });
  await open(page);
  await expect.poll(async () => (await nowPlace(page)).scrollLeft).toBeGreaterThan(0);
  const first = (await nowPlace(page)).scrollLeft;
  await page.clock.fastForward("01:00:00");
  await expect.poll(async () => (await nowPlace(page)).scrollLeft).toBeGreaterThan(first + 80);

  await page.getByTestId("day-scroller").hover();
  await page.mouse.wheel(-2000, 0);
  await expect.poll(async () => (await nowPlace(page)).scrollLeft).toBe(0);
  await page.clock.fastForward("01:00:00");
  await expect(page.getByTestId("now-line")).toContainText("14:30");
  await settle(page);
  expect((await nowPlace(page)).scrollLeft).toBe(0);
});
