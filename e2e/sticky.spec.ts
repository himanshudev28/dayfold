import type { Page } from "@playwright/test";
import { createInitialState } from "../src/lib/seed";
import type { StickyItem } from "../src/lib/types";
import { expect, open, ready, saved, seedPlanner, settle, STORAGE_KEY, test } from "./helpers";

/* The section is drawn in the sidebar and in the drawer; by role only the one on screen is found */
const sticky = (page: Page) => page.getByRole("region", { name: "Sticky" });
const field = (page: Page) => sticky(page).getByLabel("New sticky item");
const row = (page: Page, text: string) => sticky(page).getByRole("button", { name: `Edit: ${text}`, exact: true });
const editor = (page: Page) => sticky(page).getByLabel("Edit sticky item");
const items = async (page: Page) => ((await saved(page)).sticky ?? []) as StickyItem[];
const texts = async (page: Page) => (await items(page)).map((x) => x.text);
const FULL = "30 is the most that fits. Remove one to add another.";

/** The demo with this list. Its day is today, so nothing rolls over. */
function withList(page: Page, list: StickyItem[]) {
  const now = new Date();
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
  return seedPlanner(page, { ...createInitialState(today), sticky: list });
}
const note = (id: string, text = id): StickyItem => ({ id, text, kind: "note", done: false });

test("a note and a to-do can be added, ticked, edited and removed, with Undo", async ({ page }) => {
  await open(page);
  await expect(sticky(page)).toContainText("Stays until you remove it");
  const before = await texts(page);

  await field(page).fill("Meter number 4417");
  await field(page).press("Enter");
  await expect(field(page)).toHaveValue("");
  const todo = sticky(page).getByRole("button", { name: "To-do", exact: true });
  await expect(todo).toHaveAttribute("aria-pressed", "false");
  await todo.click();
  await expect(todo).toHaveAttribute("aria-pressed", "true");
  await field(page).fill("Fix the garden gate");
  await sticky(page).getByRole("button", { name: "Add to Sticky" }).click();
  await expect.poll(() => texts(page)).toEqual(["Fix the garden gate", "Meter number 4417", ...before]);
  expect((await items(page)).slice(0, 2).map((x) => x.kind)).toEqual(["todo", "note"]);

  // Only a to-do has a tick
  await expect(sticky(page).getByRole("button", { name: /^Mark (not )?done: Meter/ })).toHaveCount(0);
  await sticky(page).getByRole("button", { name: "Mark done: Fix the garden gate" }).click();
  await expect(sticky(page).getByRole("button", { name: "Mark not done: Fix the garden gate" })).toBeVisible();
  await expect.poll(async () => (await items(page))[0].done).toBe(true);

  // Leaving the field saves
  await row(page, "Meter number 4417").click();
  await editor(page).fill("Meter number 4471");
  await page.getByRole("heading", { name: "Day notes" }).click();
  await expect(row(page, "Meter number 4471")).toBeVisible();

  await sticky(page).getByRole("button", { name: "Remove: Meter number 4471" }).click();
  await expect(row(page, "Meter number 4471")).toHaveCount(0);
  await expect.poll(() => texts(page)).toEqual(["Fix the garden gate", ...before]);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(() => texts(page)).toEqual(["Fix the garden gate", "Meter number 4471", ...before]);

  // It is a list of its own: neither the day's notes nor its tasks changed
  const state = await saved(page);
  expect(JSON.stringify([state.notes, state.tasks])).not.toContain("garden gate");
});

test("all of it works from the keyboard", async ({ page }) => {
  await withList(page, [note("a", "first"), note("b", "second")]);
  await open(page);
  await field(page).focus();
  await page.keyboard.press("Shift+Tab");
  await expect(sticky(page).getByRole("button", { name: "To-do", exact: true })).toBeFocused();
  await page.keyboard.press("Space");
  await page.keyboard.press("Tab");
  await page.keyboard.type("typed");
  await page.keyboard.press("Enter");
  await expect(field(page)).toBeFocused();
  await expect.poll(() => items(page)).toMatchObject([{ text: "typed", kind: "todo" }, { text: "first" }, { text: "second" }]);

  // Escape drops the edit, Enter keeps it, and both give the focus back to the item
  await row(page, "first").focus();
  await page.keyboard.press("Enter");
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type(" dropped");
  await page.keyboard.press("Escape");
  await expect(row(page, "first")).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.type(" kept");
  await page.keyboard.press("Enter");
  await expect(row(page, "first kept")).toBeFocused();
  await settle(page);
  expect(await texts(page)).toEqual(["typed", "first kept", "second"]);

  // The same small toggle turns an item into a to-do; going to it does not end the edit
  await page.keyboard.press("Enter");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Space");
  await page.keyboard.press("Tab");
  await expect(editor(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(sticky(page).getByRole("button", { name: "Mark done: first kept" })).toBeVisible();

  // Removing moves the focus to a neighbour, not to the top of the page
  await sticky(page).getByRole("button", { name: "Remove: first kept" }).focus();
  await page.keyboard.press("Enter");
  await expect(row(page, "second")).toBeFocused();
  await expect.poll(() => texts(page)).toEqual(["typed", "second"]);
});

test("the list stays after a reload and after a change of day, unlike the day's notes", async ({ page }) => {
  await page.clock.install({ time: new Date(2027, 2, 10, 23, 59, 30) });
  await open(page);
  await field(page).fill("Still here tomorrow");
  await field(page).press("Enter");
  await expect.poll(() => texts(page)).toContain("Still here tomorrow");
  const before = await items(page);
  await page.clock.fastForward("02:00");
  await expect.poll(async () => (await saved(page)).currentDate).toBe("2027-03-11");
  await expect(page.getByText("No notes yet today.")).toBeVisible();
  await expect(row(page, "Still here tomorrow")).toBeVisible();
  expect(await items(page)).toEqual(before);
  await page.reload();
  await ready(page);
  await expect(row(page, "Still here tomorrow")).toBeVisible();
  expect(await items(page)).toEqual(before);
});

test("a planner saved before Sticky opens with an empty list that says what it is", async ({ page }) => {
  const old = createInitialState("2027-03-10");
  delete old.sticky;
  await page.clock.install({ time: new Date(2027, 2, 10, 9, 0) });
  await seedPlanner(page, old);
  await open(page);
  await expect(sticky(page)).toContainText("Nothing here yet. Unlike today's notes and tasks, these stay.");
  await expect(page.getByText(/unreadable/)).toHaveCount(0);
  await field(page).fill("First one");
  await field(page).press("Enter");
  await expect(row(page, "First one")).toBeVisible();
  await expect(sticky(page)).not.toContainText("Nothing here yet");
});

test("a tab still open on the older version cannot wipe the list", async ({ page, context }) => {
  await withList(page, [note("a", "keep me")]);
  await open(page);
  await settle(page); // a tab writes back what it loaded, over anything saved in that moment
  // Any page of the site that does not run the app. It saves like that version did: all but the list
  const older = await context.newPage();
  await older.goto("/icons/icon-32.png");
  await older.evaluate((key) => {
    const state = JSON.parse(window.localStorage.getItem(key)!);
    delete state.sticky;
    window.localStorage.setItem(key, JSON.stringify({ ...state, steps: 4444 }));
  }, STORAGE_KEY);
  await expect.poll(() => texts(page)).toEqual(["keep me"]);
  expect((await saved(page)).steps).toBe(4444);
  await expect(row(page, "keep me")).toBeVisible();
});

test("the limits are told quietly, and nothing typed is lost", async ({ page }) => {
  await withList(page, Array.from({ length: 29 }, (_, i) => note(`i${i}`)));
  await open(page);
  await field(page).focus();
  await page.evaluate((text) => document.execCommand("insertText", false, text), "x".repeat(300));
  await expect(field(page)).toHaveValue("x".repeat(200));
  await expect(sticky(page).getByRole("status").first()).toHaveText("200 characters is the most one can hold.");
  await field(page).press("Enter");
  await expect(sticky(page).getByText(FULL)).toBeVisible();

  await field(page).fill("one too many");
  await field(page).press("Enter");
  await settle(page);
  expect(await items(page)).toHaveLength(30);
  await expect(field(page)).toHaveValue("one too many");
  await sticky(page).getByRole("button", { name: "Remove: i0", exact: true }).click();
  await expect(sticky(page).getByText(FULL)).toHaveCount(0);
  await field(page).press("Enter");
  await expect.poll(async () => (await texts(page))[0]).toBe("one too many");
});

test("dark mode draws it in the dark colours, with text that can be read", async ({ page }) => {
  await withList(page, [{ ...note("a", "ticked"), kind: "todo", done: true }, note("b", "plain")]);
  await open(page);
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(sticky(page).getByRole("list")).toHaveCSS("background-color", "rgb(57, 45, 24)");
  await expect(row(page, "plain")).toHaveCSS("color", "rgb(238, 241, 251)");
  await expect(row(page, "ticked")).toHaveCSS("color", "rgb(180, 188, 216)");
  await expect(row(page, "ticked")).toHaveCSS("text-decoration-line", "line-through");
  await expect(field(page)).toHaveCSS("color", "rgb(238, 241, 251)");
});

test("with reduced motion items come and go without moving", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await withList(page, [note("a", "one"), note("b", "two")]);
  await open(page);
  await field(page).fill("new");
  await field(page).press("Enter");
  await expect(row(page, "new").locator("xpath=ancestor::li")).toHaveCSS("transform", "none");
  for (const text of ["new", "one", "two"]) {
    await sticky(page).getByRole("button", { name: `Remove: ${text}`, exact: true }).click();
    await expect(row(page, text)).toHaveCount(0);
    await page.waitForTimeout(350); // sooner, it is taken for a double click
  }
  await expect(sticky(page)).toContainText("Nothing here yet.");
});

test.describe("in the drawer on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const openDrawer = (page: Page) => page.getByRole("button", { name: "Notes", exact: true }).tap();

  test("everything can be reached and tapped, and Undo is on top", async ({ page }) => {
    await open(page);
    await openDrawer(page);
    await expect(sticky(page)).toBeVisible();
    await field(page).fill("From the phone");
    await sticky(page).getByRole("button", { name: "To-do", exact: true }).tap();
    await expect(field(page)).toBeFocused(); // so the keyboard stays up
    await sticky(page).getByRole("button", { name: "Add to Sticky" }).tap();
    await expect.poll(async () => (await items(page))[0]).toMatchObject({ text: "From the phone", kind: "todo" });

    // Big enough for a finger, without having to hover first
    const small = await sticky(page).getByRole("button").evaluateAll((all) =>
      all
        .map((el) => ({ name: el.getAttribute("aria-label") ?? el.textContent, box: el.getBoundingClientRect(), seen: getComputedStyle(el).opacity }))
        .filter(({ box, seen }) => box.width < 43.5 || box.height < 43.5 || Number(seen) < 0.4)
        .map(({ name }) => name),
    );
    expect(small).toEqual([]);

    await sticky(page).getByRole("button", { name: "Mark done: From the phone" }).tap();
    await expect.poll(async () => (await items(page))[0].done).toBe(true);
    await sticky(page).getByRole("button", { name: "Remove: From the phone" }).tap();
    await expect.poll(() => texts(page)).not.toContain("From the phone");
    await page.getByRole("button", { name: "Undo", exact: true }).tap();
    await expect.poll(async () => (await items(page))[0]).toMatchObject({ text: "From the phone", done: true });
    await expect(sticky(page)).toBeVisible();
  });

  test("Escape ends an edit and not the drawer; what is being typed waits for it to open again", async ({ page }) => {
    await open(page);
    await openDrawer(page);
    const [first] = await texts(page);
    await row(page, first).tap();
    await editor(page).fill("not this");
    await sticky(page).getByRole("listitem").getByRole("button", { name: "To-do", exact: true }).tap();
    await expect(editor(page)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(editor(page)).toHaveCount(0);
    await expect(row(page, first)).toBeVisible();

    await field(page).fill("half typed");
    // The sidebar is in the page too, only not shown
    const twice = await page.evaluate(() => {
      const ids = [...document.querySelectorAll("[id]")].map((el) => el.id);
      return ids.filter((id, i) => ids.indexOf(id) !== i);
    });
    expect(twice).toEqual([]);
    await page.getByRole("button", { name: "Close notes" }).tap();
    await expect(sticky(page)).toHaveCount(0);
    await openDrawer(page);
    await expect(field(page)).toHaveValue("half typed");
    await settle(page);
    expect((await texts(page))[0]).toBe(first);
  });
});
