/**
 * Two windows of one browser, on the same planner: two pages of one context, so
 * they share storage and hear each other's writes.
 */
import { expect, type Page } from "@playwright/test";

/** Resolves once this window has read its planner and drawn it. */
const loaded = (page: Page) => expect(page.locator(".dl:not([data-settling])")).toBeVisible();

/**
 * Opens a second window beside `first`, which must already be set up: call it
 * after `open(page)`, or `openAccount(page)` for a signed-in planner. Pass the
 * test's `consoleErrors` so the second window is held to the same rule.
 */
export async function twoTabs(first: Page, consoleErrors: string[], path = "/") {
  await loaded(first);
  const second = await first.context().newPage();
  second.on("console", (m) => m.type() === "error" && consoleErrors.push(`second window: ${m.text()}`));
  second.on("pageerror", (e) => consoleErrors.push(`second window: ${e.message}`));
  await second.goto(path);
  await loaded(second);
  return [first, second] as const;
}
