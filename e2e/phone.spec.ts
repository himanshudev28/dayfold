import { expect, open, test, VIEWS } from "./helpers";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test("phone size: every view fits, and More opens", async ({ page }) => {
  await open(page);
  const bar = page.getByRole("navigation", { name: "Mobile navigation" });
  for (const view of VIEWS) {
    // The bar holds seven pages; the others are in More
    if (view === "Library" || view === "Journal") {
      await bar.getByRole("button", { name: "More" }).click();
      await page.getByRole("dialog", { name: "More" }).getByRole("button", { name: view, exact: true }).click();
    } else await bar.getByRole("button", { name: view, exact: true }).click();
    await page.waitForTimeout(350);
    const wider = await page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      window.scrollTo(1000, window.scrollY);
      return { scrolled: window.scrollX, extra: document.documentElement.scrollWidth - width };
    });
    expect(wider, view).toEqual({ scrolled: 0, extra: 0 });
  }
  await bar.getByRole("button", { name: "More" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
