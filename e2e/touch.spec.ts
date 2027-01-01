import type { CDPSession, Page } from "@playwright/test";
import { expect, open, saved, settle, test } from "./helpers";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

// Real touch input, so the browser itself decides whether the page scrolls
const touch = (cdp: CDPSession, type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
  cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });

async function setUp(page: Page) {
  await page.clock.setFixedTime(new Date(2027, 2, 10, 8, 0));
  await open(page);
  const block = (await saved(page)).blocks.find((b: { title: string }) => b.title === "Deep work: pitch deck");
  const target = page.getByRole("button", { name: new RegExp(`^${block.title},`) });
  await target.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(1400); // the card's entrance
  const box = (await target.boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const scroll = () => page.evaluate(() => document.querySelector("main")!.scrollTop);
  const start = async () => (await saved(page)).blocks.find((b: { id: string }) => b.id === block.id).startMin;
  return { block, cdp, scroll, start, x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test("a swipe over a block scrolls the page and moves nothing", async ({ page }) => {
  const { block, cdp, scroll, start, x, y } = await setUp(page);
  const before = await scroll();
  await touch(cdp, "touchStart", x, y);
  for (let i = 1; i <= 10; i++) await touch(cdp, "touchMove", x, y - i * 14);
  await touch(cdp, "touchEnd");
  await expect.poll(scroll).toBeGreaterThan(before + 40);
  await settle(page);
  expect(await start()).toBe(block.startMin);
});

test("press and hold lifts a block, then dragging moves it to another row", async ({ page }) => {
  const { block, cdp, scroll, start, x, y } = await setUp(page);
  const before = await scroll();
  const rowTop = async (from: number) => (await page.locator(`[data-row="${from}"]`).boundingBox())!.y;
  const down = (await rowTop(720)) - (await rowTop(540));
  await touch(cdp, "touchStart", x, y);
  await page.waitForTimeout(400);
  await expect(page.getByTestId("drag-time")).toBeVisible();
  for (let i = 1; i <= 10; i++) await touch(cdp, "touchMove", x, y + (down * i) / 10);
  // Held, so the page has not scrolled under the finger; dropping may change a row's height
  expect(Math.abs((await scroll()) - before)).toBeLessThan(2);
  await touch(cdp, "touchEnd");
  await expect.poll(start).toBe(block.startMin + 180);
});

test("a tap opens a block; holding it still does not", async ({ page }) => {
  const { block, cdp, start, x, y } = await setUp(page);
  await touch(cdp, "touchStart", x, y);
  await page.waitForTimeout(400);
  await touch(cdp, "touchEnd");
  await page.waitForTimeout(300);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await touch(cdp, "touchStart", x, y);
  await touch(cdp, "touchEnd");
  await expect(page.getByRole("dialog")).toBeVisible();
  await settle(page);
  expect(await start()).toBe(block.startMin);
});

test("the sleep dial lets the page scroll, but its moon still drags", async ({ page }) => {
  await open(page);
  await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("button", { name: "Health" }).click();
  const moon = page.getByRole("slider", { name: /bed/i });
  await moon.evaluate((el) => el.closest("svg")!.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(900); // the card's entrance
  const cdp = await page.context().newCDPSession(page);
  const scroll = () => page.evaluate(() => document.querySelector("main")!.scrollTop);
  const bed = async () => (await saved(page)).sleepBedMin as number;

  const dial = (await moon.evaluate((el) => el.closest("svg")!.getBoundingClientRect().toJSON())) as DOMRect;
  const [x, y, top, was] = [dial.x + dial.width / 2, dial.y + dial.height * 0.8, await scroll(), await bed()];
  await touch(cdp, "touchStart", x, y);
  for (let i = 1; i <= 10; i++) await touch(cdp, "touchMove", x, y - i * 14);
  await touch(cdp, "touchEnd");
  await expect.poll(scroll).toBeGreaterThan(top + 40);
  await settle(page);
  expect(await bed()).toBe(was);

  await page.waitForTimeout(800); // let the fling stop
  const knob = (await moon.boundingBox())!;
  const [kx, ky, still] = [knob.x + knob.width / 2, knob.y + knob.height / 2, await scroll()];
  await touch(cdp, "touchStart", kx, ky);
  for (let i = 1; i <= 8; i++) await touch(cdp, "touchMove", kx + i * 6, ky - i * 6);
  await touch(cdp, "touchEnd");
  await expect.poll(bed).not.toBe(was);
  expect(await scroll()).toBe(still);
});
