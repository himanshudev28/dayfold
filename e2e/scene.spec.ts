import { expect, open, test } from "./helpers";

test("the scene follows the clock, and a picked one is only a preview", async ({ page }) => {
  await page.clock.install({ time: new Date(2027, 2, 10, 20, 0) });
  await open(page);
  const scene = (name: string) => page.getByRole("button", { name, exact: true });
  await expect(scene("Dusk (now)")).toHaveAttribute("aria-pressed", "true");

  await scene("Dawn").click();
  await expect(scene("Dawn")).toHaveAttribute("aria-pressed", "true");

  await page.clock.fastForward("31:00"); // 20:31
  await expect(scene("Night (now)")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Good night.");
});

test("the greeting follows the clock through the day", async ({ page }) => {
  await page.clock.install({ time: new Date(2027, 2, 10, 1, 3) });
  await open(page);
  const greeting = page.getByRole("heading", { level: 1 });
  await expect(greeting).toHaveText("Good night.");
  for (const [forward, text] of [
    ["04:27:00", "Good morning."], // 05:30
    ["06:30:00", "Good afternoon."], // 12:00
    ["05:00:00", "Good evening."], // 17:00
    ["03:30:00", "Good night."], // 20:30
  ]) {
    await page.clock.fastForward(forward);
    await expect(greeting).toHaveText(text);
  }
});

test("each scene button has its own greeting", async ({ page }) => {
  await page.clock.install({ time: new Date(2027, 2, 10, 1, 3) });
  await open(page);
  for (const [scene, text] of [
    ["Dawn", "Good morning."],
    ["Day", "Good afternoon."],
    ["Dusk", "Good evening."],
    ["Night (now)", "Good night."],
  ]) {
    await page.getByRole("button", { name: scene, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(text);
  }
});
