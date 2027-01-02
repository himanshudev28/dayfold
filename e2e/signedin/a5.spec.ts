/* Family, Money and Calendar for a signed-in person with nothing yet: none of the demo's names or figures. */
import type { Page } from "@playwright/test";
import { expect, goTo, pageWords, test } from "../helpers";
import { openAccount, savedAccount } from "../signedin-helpers";
import { toKey } from "../../src/lib/dates";
import { createEmptyState } from "../../src/lib/seed";

const DEMO_NAMES = /Arjun|Kiki|Sudha|Ananya|Vacuum|Laundry|Car wash|School run|Bins out|goal 6|Skip 3 days|Two days pass|Electricity|Bali|Rainy-day/;
const DEMO_FIGURES = /₹1,500\b|₹45,000|\/family\//;

async function sweep(page: Page) {
  // The phone has its own bar in place of the rail
  const nav = page.getByRole("navigation", { name: page.viewportSize()!.width < 768 ? "Mobile navigation" : "Primary" });
  const goTo = (name: string) => nav.getByRole("button", { name, exact: true }).click();
  const said = async () => `${await page.locator("main").innerText()} ${await pageWords(page)}`;
  const clean = async () => {
    const text = await said();
    expect(text).not.toMatch(DEMO_NAMES);
    expect(text).not.toMatch(DEMO_FIGURES);
    await expect(page.locator('main img[src^="/family/"]')).toHaveCount(0);
  };

  await goTo("Family");
  await expect(page.getByText("Add two chores to spin")).toBeVisible();
  await expect(page.getByRole("button", { name: "Spin the chore wheel" })).toBeDisabled();
  await clean();

  await goTo("Money");
  await expect(page.getByRole("button", { name: "Set a budget" })).toBeVisible();
  await expect(page.getByText("₹0 spent today")).toBeVisible();
  await clean();

  await goTo("Calendar");
  await expect(page.getByText("Nothing coming up.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add an event" })).toBeVisible();
  await clean();
}

for (const scheme of ["light", "dark"] as const) {
  for (const [size, viewport] of [["desktop", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]] as const) {
    test(`an empty account sees nothing of the demo: ${scheme}, ${size}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await openAccount(page, { ...createEmptyState(toKey(new Date())), theme: scheme });
      await expect(page.locator(`.dl[data-theme="${scheme}"]`)).toBeVisible();
      await sweep(page);
    });
  }
}

test("Money keeps the placeholder daily figure, and Coming up lists what is added", async ({ page }) => {
  await openAccount(page);
  await goTo(page, "Money");
  await page.getByLabel("Amount").fill("20");
  await page.getByLabel("What was it").fill("Chai");
  await page.getByRole("button", { name: "Log", exact: true }).click();
  await expect(page.getByText("₹20 spent today")).toBeVisible();
  await expect.poll(async () => (await savedAccount(page))?.expenses.length).toBe(1);
  expect((await savedAccount(page))?.dailyBudget).toBeGreaterThan(0);
  expect((await savedAccount(page))?.monthBudget).toBeUndefined();

  await goTo(page, "Calendar");
  await page.getByRole("button", { name: "Add an event" }).press("Enter");
  const title = page.getByLabel("New event title");
  await expect(title).toBeFocused();
  await title.fill("Dentist");
  await title.press("Enter");
  await expect(page.getByText("Nothing coming up.", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Tomorrow", { exact: true })).toBeVisible();
});

test("Give keeps the wheel still, and acts on the chore landed on", async ({ page }) => {
  const empty = createEmptyState(toKey(new Date()));
  const ravi = { ...empty.family[0], id: "ravi", name: "Ravi", edited: true };
  const chore = (id: string, text: string, assigneeId: string) => ({ id, text, assigneeId, done: false, list: "chores" as const });
  await openAccount(page, {
    ...empty,
    family: [...empty.family, ravi],
    // Two chores worded alike: the first is Ravi's already, the second is not
    sharedLists: [chore("a", "Water plants", "ravi"), chore("c", "Iron", "maya"), chore("b", "Water plants", "maya")],
  });
  await goTo(page, "Family");
  const wheel = page.getByRole("img", { name: "Wheel with 3 chores" });
  await expect(wheel).toBeVisible();
  // Lands on the last slice, and on Ravi
  await page.evaluate(() => void (Math.random = () => 0.7));
  await page.getByRole("button", { name: "Spin the chore wheel" }).click();
  const give = page.getByRole("button", { name: "Give Water plants to Ravi" });
  await expect(give).toBeEnabled({ timeout: 10_000 });
  await expect(give).toHaveText("Give");
  const before = await wheel.locator("text").allTextContents();
  await give.click();
  await expect(give).toHaveText("Done");
  expect(await wheel.locator("text").allTextContents()).toEqual(before);
  await expect
    .poll(async () => (await savedAccount(page))?.sharedLists.filter((i) => i.assigneeId === "ravi").length)
    .toBe(2);
});
