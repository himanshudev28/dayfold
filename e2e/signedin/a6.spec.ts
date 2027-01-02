/* Today as a real, empty account: no demo figure anywhere, and every empty state's action by keyboard. */
import type { Locator, Page } from "@playwright/test";
import { toKey } from "../../src/lib/dates";
import { createEmptyState, createInitialState } from "../../src/lib/seed";
import type { PlannerState } from "../../src/lib/types";
import { expect, test } from "../helpers";
import { openAccount } from "../signedin-helpers";

const account = (theme: PlannerState["theme"]): PlannerState => ({ ...createEmptyState(toKey(new Date())), theme });

/** Every name and title the demo has, none of which an empty account may show. */
const demo = createInitialState(toKey(new Date()));
const DEMO_WORDS = [
  ...demo.blocks.map((b) => b.title),
  ...demo.tasks.map((t) => t.title),
  ...demo.books.map((b) => b.title),
  ...demo.trips.map((t) => t.title),
  ...demo.bills.map((b) => b.name),
  ...demo.birthdays.map((b) => b.name),
  ...demo.plants.map((p) => p.name),
  ...demo.contacts.map((c) => c.name),
];

const main = (page: Page) => page.locator("main");
const card = (page: Page, heading: string) =>
  main(page).locator(".dl-card").filter({ has: page.getByRole("heading", { name: heading, exact: true }) });

/** Focuses with the keyboard's own ring, presses Enter, and checks the size a finger gets. */
async function press(page: Page, button: Locator, phone: boolean) {
  await button.scrollIntoViewIfNeeded();
  // Polled: a card still arriving is drawn a little smaller
  if (phone) await expect.poll(async () => Math.round((await button.boundingBox())!.height)).toBeGreaterThanOrEqual(44);
  await button.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(button).toBeFocused();
  expect(await button.evaluate((el) => el.matches(":focus-visible") && getComputedStyle(el).outlineStyle !== "none")).toBe(true);
  await page.keyboard.press("Enter");
}

for (const [name, theme, viewport] of [
  ["light", "light", { width: 1440, height: 900 }],
  ["dark", "dark", { width: 1440, height: 900 }],
  ["on a phone", "light", { width: 390, height: 844 }],
] as const) {
  test.describe(name, () => {
    const phone = viewport.width < 500;
    test.use({ viewport, hasTouch: phone, isMobile: phone });

    test(`shows an empty account nothing built in, ${name}`, async ({ page }) => {
      await openAccount(page, account(theme), "/#today");
      await expect(card(page, "Needs attention").getByText("Nothing needs you right now.")).toBeVisible();

      // The type box's examples are the app's own words, the same for everyone
      const words = await main(page).evaluate((node) => {
        const el = node as HTMLElement;
        const examples = [...el.querySelectorAll<HTMLElement>(".dl-capture-example")].map((x) => x.innerText);
        return examples.reduce((text, example) => text.replace(example, ""), el.innerText);
      });
      for (const word of DEMO_WORDS) expect(words).not.toContain(word);
      expect(words).not.toMatch(/₹1,500\b|₹45,000|p\. 0\/|4,280|All clear/);
      expect(words).toContain("No book yet");
      expect(words).toContain("No steps logged yet");
      await expect(main(page).locator('img[src*="/covers/"]')).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

      // No tall blank card
      for (const heading of ["Today's list", "Needs attention"]) {
        expect((await card(page, heading).boundingBox())!.height).toBeLessThan(260);
      }
    });

    test(`does each empty state's action by keyboard, ${name}`, async ({ page }) => {
      await openAccount(page, account(theme), "/#today");
      const newTask = main(page).getByRole("textbox", { name: "New task" });

      const list = card(page, "Today's list");
      await expect(list.getByText("Nothing on the list.")).toBeVisible();
      // The list sends to the box in the hero; the focus timer to the list's own field
      await press(page, list.getByRole("button", { name: "Add a task" }), phone);
      await expect(page.locator("#capture-box")).toBeFocused();

      const focus = card(page, "Focus timer");
      await expect(focus.getByRole("combobox", { name: "Task to focus on" })).toHaveValue("");
      await expect(focus.getByRole("option", { name: "Just focus (no task)" })).toHaveCount(1);
      await press(page, focus.getByRole("button", { name: "Add a task" }), phone);
      await expect(newTask).toBeFocused();
      await expect(newTask).toBeInViewport();

      await press(page, main(page).getByRole("button", { name: "Add a time block" }), phone);
      const block = page.getByRole("dialog");
      await expect(block).toContainText(/time block/i);
      await page.keyboard.press("Escape");
      await expect(block).toHaveCount(0);

      await press(page, main(page).getByRole("button", { name: /Left today.*Set a budget/ }), false);
      await expect(page.getByRole("dialog")).toContainText(/budget/i);
    });

    test(`keeps the keyboard's place after the first time block is saved, ${name}`, async ({ page }) => {
      await openAccount(page, account(theme), "/#today");
      const add = main(page).getByRole("button", { name: "Add a time block" });
      await press(page, add, phone);
      const block = page.getByRole("dialog");
      await page.keyboard.type("Deep work");
      await page.keyboard.press("Enter");
      await expect(block).toHaveCount(0);

      // The empty line's button is gone: focus lands on the one now in the card's header
      await expect(main(page).getByText(/Nothing planned yet/)).toHaveCount(0);
      await expect(add).toBeFocused();
    });
  });
}
