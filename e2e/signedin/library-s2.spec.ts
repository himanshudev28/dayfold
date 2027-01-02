/* The Library as an empty account, by keyboard: a book, its pages, the chart, and two cards of one's own. */
import { toKey } from "../../src/lib/dates";
import { createEmptyState } from "../../src/lib/seed";
import { expect, test } from "../helpers";
import { openAccount, savedAccount } from "../signedin-helpers";

const runs = [
  { name: "light", theme: "light", viewport: { width: 1440, height: 900 }, phone: false, motion: "no-preference" },
  { name: "dark, phone, reduced motion", theme: "dark", viewport: { width: 390, height: 844 }, phone: true, motion: "reduce" },
] as const;

for (const run of runs) {
  test.describe(run.name, () => {
    test.use({ viewport: run.viewport, hasTouch: run.phone, isMobile: run.phone, reducedMotion: run.motion });

    test("a book, its pages and two cards", async ({ page }) => {
      const today = toKey(new Date());
      await openAccount(page, { ...createEmptyState(today), theme: run.theme }, "/#library");
      const main = page.locator("main");
      const dialog = page.getByRole("dialog");
      await expect(page.getByRole("heading", { level: 1, name: "Reading & learning" })).toBeVisible({ timeout: 30_000 });
      await expect(main).toContainText("No goal yet.");
      await expect(main).toContainText("No cards yet.");
      await expect(page.getByTestId("twelve-weeks")).toHaveCount(0);
      await expect(main.locator("[data-bar]")).toHaveCount(0);

      await page.getByTestId("no-books").getByRole("button", { name: "Add book" }).press("Enter");
      await dialog.getByLabel("Title").fill("My own book");
      await dialog.getByLabel("Pages").fill("120");
      const reading = dialog.getByRole("radio", { name: /Reading/ });
      if (await reading.count()) await reading.first().press("Space");
      await dialog.getByRole("button", { name: /^Add/ }).press("Enter");
      await expect(dialog).toHaveCount(0);
      const start = main.getByRole("button", { name: "Start reading My own book" });
      if (await start.count()) await start.press("Enter");

      const ten = main.getByRole("button", { name: "+10 pages" });
      await ten.press("Enter");
      await expect(main).toContainText("110 pages left");
      const todayBar = main.locator("[data-bar]").last();
      await expect(todayBar).toHaveAttribute("data-pages", "10");
      await expect(page.getByTestId("twelve-weeks")).toContainText("1-day run");
      await page.getByRole("button", { name: "Undo", exact: true }).press("Enter");
      await expect(main).toContainText("120 pages left");
      await expect(main.locator("[data-bar]")).toHaveCount(0);
      await ten.press("Enter");
      await main.getByRole("slider", { name: "Current page" }).press("ArrowRight");
      await expect(main.locator("[data-bar]").last()).toHaveAttribute("data-pages", "11");
      const slider = main.getByRole("slider", { name: "Current page" });
      for (const key of ["ArrowLeft", "ArrowRight", "Home", "End"]) await slider.press(key);
      await expect(main.locator("[data-bar]").last()).toHaveAttribute("data-pages", "120");
      await slider.press("Home");
      for (let i = 0; i < 11; i++) await slider.press("ArrowRight");
      await expect(main.locator("[data-bar]").last()).toHaveAttribute("data-pages", "11");

      // "Read" by mistake, then back: the page and the count return
      await main.getByRole("button", { name: "Open My own book" }).press("Enter");
      await dialog.getByRole("button", { name: "Read", exact: true }).press("Enter");
      await expect(main.locator("[data-bar]").last()).toHaveAttribute("data-pages", "120");
      await dialog.getByRole("button", { name: "Reading", exact: true }).press("Enter");
      await expect(main.locator("[data-bar]").last()).toHaveAttribute("data-pages", "11");
      await expect(dialog).toContainText("Page 11 of 120");
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);

      // Goals of one's own
      await main.getByRole("button", { name: "Set a goal" }).press("Enter");
      await page.getByLabel("Books this year").fill("12");
      await page.getByLabel("Pages a day").fill("20");
      await page.getByLabel("Pages a day").press("Enter");
      await expect(main).toContainText("12 books in");
      await expect(main).toContainText("goal 20");
      await expect(main).toContainText("at 20 pages a day");
      await expect(main.getByRole("button", { name: "Edit goals" })).toBeFocused();

      // The drawer: title, author, pages and colour
      await main.getByRole("button", { name: "Open My own book" }).press("Enter");
      await dialog.getByRole("button", { name: "Edit details" }).press("Enter");
      await dialog.getByLabel("Title").fill("A new title");
      await dialog.getByLabel("Author").fill("Asha Rao");
      await dialog.getByLabel("Pages in the book").fill("200");
      await dialog.getByRole("radio", { name: "Coral" }).press("Space");
      await page.keyboard.press("ArrowRight");
      await expect(dialog.getByRole("radio", { name: "Pink" })).toBeChecked();
      await dialog.getByRole("button", { name: "Save details" }).press("Enter");
      await expect(dialog.getByRole("heading", { name: "A new title" })).toBeVisible();
      await expect(dialog.getByRole("button", { name: "Edit details" })).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);

      // Two cards, then flip them
      await main.getByRole("button", { name: "Add your first card" }).press("Enter");
      await expect(dialog.getByLabel("Front: the word or phrase")).toBeFocused();
      await dialog.getByLabel("Language").fill("Tamil");
      for (const [front, back] of [["Vanakkam", "Hello"], ["Nandri", "Thank you"]]) {
        await dialog.getByLabel("Front: the word or phrase").fill(front);
        await dialog.getByLabel("Back: what it means").fill(back);
        await dialog.getByLabel("Back: what it means").press("Enter");
      }
      await dialog.getByRole("button", { name: "Move Nandri up" }).press("Enter");
      await expect(dialog.getByRole("listitem").first()).toContainText("Nandri");
      await dialog.getByRole("button", { name: "Edit Nandri" }).press("Enter");
      const edit = dialog.getByRole("form", { name: "Edit Nandri" });
      await edit.getByLabel("Back: what it means").fill("Thanks");
      await edit.getByLabel("Back: what it means").press("Enter");
      await dialog.getByRole("button", { name: "Delete Vanakkam" }).press("Enter");
      await expect(dialog.getByRole("listitem")).toHaveCount(1);
      // Undo inside the drawer, reached the way a person reaches it
      const undo = dialog.getByRole("button", { name: "Undo deleting Vanakkam" });
      for (let i = 0; i < 20 && !(await undo.evaluate((b) => b === document.activeElement)); i++) await page.keyboard.press("Tab");
      await expect(undo).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(dialog.getByRole("listitem")).toHaveCount(2);
      await dialog.getByRole("button", { name: "Close", exact: true }).press("Enter");
      await expect(dialog).toHaveCount(0);

      const cards = page.getByTestId("language");
      await expect(cards.getByRole("heading", { name: "Tamil" })).toBeVisible();
      await expect(cards).toContainText("Card 1 of 2");
      await expect(cards.getByRole("button", { name: "Edit cards" })).toBeFocused();
      await cards.getByRole("button", { name: /Show the meaning/ }).last().press("Enter");
      await expect(cards.getByRole("button", { name: "Meaning: Thanks Flip back" })).toBeVisible();
      await cards.getByRole("button", { name: "Got it" }).press("Enter");
      await expect(cards).toContainText("Card 2 of 2 · 10 xp");
      await cards.getByRole("button", { name: /Show the meaning/ }).last().press("Enter");
      await expect(cards.getByRole("button", { name: "Meaning: Hello Flip back" })).toBeVisible();
      await cards.getByRole("button", { name: "Again" }).press("Enter");
      await expect(cards).toContainText("Card 1 of 2");

      // Nothing sticks out sideways
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `/private/tmp/claude-501/s/102077782302/scratchpad/r2/S2-library/flow-${run.theme}.png`, fullPage: true });

      await expect.poll(async () => (await savedAccount(page))?.books[0]).toMatchObject({ title: "A new title", author: "Asha Rao", pages: 200, currentPage: 11, coverTone: "pink" });
      expect((await savedAccount(page))?.extras?.set).toMatchObject({ language: "Tamil", booksGoal: 12, pagesGoal: 20, pagesRead: { [today]: 11 } });
    });
  });
}
