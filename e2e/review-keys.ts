import { expect, type Locator, type Page } from "@playwright/test";

/** Reaches `target` with Tab alone, which also shows that the keyboard can. */
export async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let i = 0; i < 60; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Tab never reached ${target}`);
}

export async function pressOn(page: Page, target: Locator, key = "Enter") {
  await tabTo(page, target);
  await page.keyboard.press(key);
}

export async function startReview(page: Page) {
  await pressOn(page, page.getByRole("tab", { name: "Review", exact: true }));
  await pressOn(page, page.getByRole("button", { name: /^(Start|Edit) review$/ }));
  return page.getByRole("dialog", { name: "Weekly review" });
}
