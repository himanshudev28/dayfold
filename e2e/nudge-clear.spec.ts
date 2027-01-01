/** The ambient pop-up has room of its own: it never lies on the page's cards. */
import { expect, ready, test } from "./helpers";

// Pop-ups keep waking hours, and framer's motion does not run on a faked clock,
// so the browser gets the time zone in which it is about noon now
const east = 12 - new Date().getUTCHours();
test.use({ timezoneId: `Etc/GMT${east > 0 ? "-" : "+"}${Math.abs(east)}` });

for (const [name, size] of [
  ["desktop", { width: 1440, height: 900 }],
  ["phone", { width: 390, height: 844 }],
] as const) {
  test(`the pop-up is clear of the page on a ${name}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto("/#health");
    await ready(page);
    const card = page.locator('[aria-live="polite"] > .fixed.z-30');
    const room = async () => (await page.locator("main").boundingBox())!;
    // The first one comes twenty seconds in
    await expect(card).toHaveCSS("opacity", "1", { timeout: 30_000 });
    const pop = (await card.boundingBox())!;
    const main = await room();
    expect(pop.y, "below the page").toBeGreaterThanOrEqual(main.y + main.height);
    expect(pop.y + pop.height).toBeLessThanOrEqual(size.height);
    for (const other of ["Notes", "Quick add mobile"]) {
      const button = page.getByRole("button", { name: other, exact: true });
      const box = (await button.isVisible()) ? (await button.boundingBox())! : null;
      if (box) expect(pop.x + pop.width <= box.x || pop.y >= box.y + box.height || pop.y + pop.height <= box.y).toBe(true);
    }
    // Gone, and the page has its room back
    await expect(card).toHaveCount(0, { timeout: 10_000 });
    const after = await room();
    expect(after.y + after.height).toBe(size.height);
  });
}
