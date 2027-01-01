import { twoTabs } from "../tests/helpers/twoTabs";
import { expect, open, saved, settle, STORAGE_KEY, test } from "./helpers";
import { tapInTurns } from "./two-windows-helpers";

test.setTimeout(90_000);

test("every tap in two windows of a guest counts once, and one goes on when the other is closed", async ({ page, consoleErrors }) => {
  await open(page);
  await tapInTurns(await twoTabs(page, consoleErrors), saved);
});

test("one window at a time has the lead, and the one in use gets it", async ({ page, consoleErrors }) => {
  await open(page);
  const [a, b] = await twoTabs(page, consoleErrors);
  const leader = () => a.evaluate((key) => window.localStorage.getItem(`${key}:lead`), STORAGE_KEY);
  const held = () => a.evaluate(async () => (await navigator.locks.query()).held!.filter((l) => l.name!.startsWith("dayfold-lead:")).length);
  const tap = (p: typeof a) => p.getByRole("button", { name: "Add glass of water" }).click();
  await tap(a);
  await settle(a);
  const first = await leader();
  await tap(b);
  await expect.poll(leader).not.toBe(first);
  await settle(b);
  expect(await held()).toBe(1);
  // Nobody writes when nobody does anything
  const was = await a.evaluate((key) => window.localStorage.getItem(key), STORAGE_KEY);
  await a.waitForTimeout(3000);
  expect(await a.evaluate((key) => window.localStorage.getItem(key), STORAGE_KEY)).toBe(was);
});
