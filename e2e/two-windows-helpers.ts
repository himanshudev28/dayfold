/** Water, tapped in two windows of one browser. */
import { expect, type Page } from "@playwright/test";
import type { PlannerState } from "../src/lib/types";

const glass = (page: Page) => page.getByRole("button", { name: "Add glass of water" });
const tile = (page: Page) => page.locator(".dl-kpi-row > div").filter({ has: glass(page) });

/** Taps now in one window and now in the other. Then one is closed and the other goes on. Eight taps: a day holds 12, and the demo starts with 4. */
export async function tapInTurns([a, b]: readonly [Page, Page], saved: (page: Page) => Promise<PlannerState | null>) {
  const start = (await saved(a))!.waterGlasses;
  /** On screen in these windows, and in storage. */
  const has = async (taps: number, ...pages: Page[]) => {
    for (const page of pages) {
      await expect(tile(page)).toContainText(new RegExp(`Water${start + taps}/`), { timeout: 10_000 });
      await expect.poll(async () => (await saved(page))!.waterGlasses - start).toBe(taps);
    }
  };

  for (let i = 0; i < 4; i += 1) await glass(i % 2 ? b : a).click();
  await has(4, a, b);

  // Both at the same moment
  await Promise.all([glass(a).click(), glass(b).click()]);
  await has(6, a, b);

  // The window goes before its last tap was saved in its own time
  await glass(b).click();
  const closed = b.waitForEvent("close");
  await b.close({ runBeforeUnload: true });
  await closed;
  await has(7, a);
  await glass(a).click();
  await has(8, a);
  await a.reload();
  await has(8, a);
}
