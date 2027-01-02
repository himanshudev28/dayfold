/** The shell as a signed-in, empty account: first render and the side panel's rings. */
import { createEmptyState } from "../../src/lib/seed";
import { toKey } from "../../src/lib/dates";
import { expect, test } from "../helpers";
import { loaded, openAccount } from "../signedin-helpers";

const empty = () => ({ ...createEmptyState(toKey(new Date())), habits: [] });

test("with no habits the rings draw without an error, on a first load and a reload", async ({ page }) => {
  await openAccount(page, empty()); // the fixture fails on any console error
  await expect(page.getByText("TODAY SO FAR")).toBeVisible();
  await page.reload();
  await loaded(page);
  const offsets = await page.locator("circle[stroke-dashoffset]").evaluateAll((all) => all.map((c) => c.getAttribute("stroke-dashoffset")));
  expect(offsets.length).toBeGreaterThan(0);
  expect(offsets.filter((o) => !Number.isFinite(Number(o)))).toEqual([]);
});
