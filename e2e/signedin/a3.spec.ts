/* Library, Journal and Plans as a real, empty account: nothing in them comes from code. */
import { addBook } from "../../src/lib/books/model";
import { toKey } from "../../src/lib/dates";
import { createEmptyState, createInitialState } from "../../src/lib/seed";
import { expect, goTo, pageWords, test } from "../helpers";
import { openAccount } from "../signedin-helpers";

const demo = createInitialState(toKey(new Date()));
const DEMO_WORDS = [
  ...demo.books.map((b) => b.title),
  ...demo.journalEntries.map((e) => e.title),
  ...demo.goals.map((g) => g.title),
  ...demo.family.slice(1).map((m) => m.name),
  "9-day",
  "3-day run",
  "Lesson",
  "Spanish",
  "Pages a day",
  "Milestones this year",
  "Ran 14k",
  "At your pace",
];
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NOTHING_BUILT_IN = new RegExp(DEMO_WORDS.map((w) => `\\b${escape(w)}\\b`).join("|"));

for (const theme of ["light", "dark"] as const) {
  test.describe(theme, () => {
    test.use({ colorScheme: theme });

    test("an empty account sees its own Library, Journal and Plans", async ({ page }) => {
      // A saved theme wins over the system's, so the dark run saves a dark one
      await openAccount(page, { ...createEmptyState(toKey(new Date())), theme });
      await expect(page.locator(".dl").first()).toHaveAttribute("data-theme", theme);
      const clean = async () => expect((await page.locator("main").innerText()) + (await pageWords(page))).not.toMatch(NOTHING_BUILT_IN);

      await goTo(page, "Library");
      await expect(page.getByText("Add your first book.")).toBeVisible();
      await expect(page.getByTestId("shelf")).toHaveCount(0);
      await clean();
      await page.getByTestId("no-books").getByRole("button", { name: "Add book" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.keyboard.press("Escape");

      await goTo(page, "Journal");
      await expect(page.getByText("No entries yet. Write your first one.")).toBeVisible();
      await expect(page.getByText(/0 days logged/)).toBeVisible();
      await clean();

      await goTo(page, "Plans");
      await expect(page.getByText("No goals yet.", { exact: true })).toBeVisible();
      await expect(page.getByText("No milestones yet.")).toBeVisible();
      await clean();
      await page.getByRole("tab", { name: "Review", exact: true }).click();
      await expect(page.getByText("No reviews yet.")).toBeVisible();
      await clean();
      await page.getByRole("tab", { name: /Goals/ }).click();
      await page.getByRole("button", { name: "Add a goal" }).press("Enter");
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.keyboard.press("Escape");
      // The line and its button are gone: focus lands on the new goal's row
      await expect(page.getByRole("button", { name: /New goal.*0/ }).last()).toBeFocused();
    });
  });
}

test("the first book added from the empty line leaves focus on the shelf's button", async ({ page }) => {
  await openAccount(page);
  await goTo(page, "Library");
  await expect(page.locator("main")).not.toContainText("Pull a book off the shelf");
  await page.getByTestId("no-books").getByRole("button", { name: "Add book" }).press("Enter");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill("My own book");
  await dialog.getByLabel("Pages").fill("120");
  await dialog.getByRole("button", { name: /^Add/ }).press("Enter");
  await expect(page.getByTestId("shelf").getByRole("button", { name: "Add book" })).toBeFocused();
});

test("an account with a book and a goal sees their real figures", async ({ page }) => {
  const state = addBook(createEmptyState(toKey(new Date())), { id: "mine", title: "My own book", author: "Me", pages: 120, status: "reading" });
  state.goals = [{ ...demo.goals[0], id: "goal-own", title: "Own goal", shortTitle: "Own", tagline: "", milestones: [{ id: "m1", text: "One", done: true }, { id: "m2", text: "Two", done: false }] }];
  state.selectedGoalId = "goal-own";
  await openAccount(page, state);
  await goTo(page, "Library");
  await expect(page.getByText("120 pages left").first()).toBeVisible();
  await expect(page.getByTestId("shelf")).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/Chapter \d|Done by|pages a day|Spanish/);
  await goTo(page, "Plans");
  await expect(page.getByText("1 of 2 milestones done")).toBeVisible();
});
