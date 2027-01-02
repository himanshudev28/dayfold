import { expect, goTo, open, quickAdd, ready, saved, settle, test } from "./helpers";

test("a new task can be added and ticked, and is still there after a reload", async ({ page }) => {
  await open(page);
  const field = page.getByLabel("New task");
  await field.fill("Post the parcel");
  await field.press("Enter");
  await page.getByRole("button", { name: "Toggle Post the parcel" }).click();
  const task = async () => (await saved(page)).tasks.find((t: { title: string }) => t.title === "Post the parcel");
  await expect.poll(async () => (await task())?.done).toBe(true);
  await page.reload();
  await ready(page);
  // The newest task waits behind the fold of "Later today"
  await page.getByRole("button", { name: /^See all/ }).click();
  await expect(page.getByRole("button", { name: "Toggle Post the parcel" })).toBeVisible();
  expect((await task()).done).toBe(true);
});

test("Quick Add reads rupees and dates", async ({ page }) => {
  await open(page);
  await quickAdd(page, "Auto rickshaw ₹85");
  await expect
    .poll(async () => (await saved(page)).expenses.find((e: { label: string }) => e.label === "Auto rickshaw"))
    .toMatchObject({ amount: 85, category: "Transport" });

  await quickAdd(page, "Dinner with Priya tomorrow at 8pm");
  const tomorrow = await page.evaluate(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  await expect
    .poll(async () => (await saved(page)).calendarEvents.find((e: { title: string }) => e.title === "Dinner with Priya"))
    .toMatchObject({ date: tomorrow, time: "20:00" });
});

test("Quick Add keeps the window open and says why it cannot save", async ({ page }) => {
  await open(page);
  const before = (await saved(page)).expenses.length;
  const field = await quickAdd(page, "₹-50 refund");
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(/refund/i);
  await expect(field).toHaveValue("₹-50 refund");
  await settle(page);
  expect((await saved(page)).expenses).toHaveLength(before);
});

test("logging an expense changes the month total", async ({ page }) => {
  await open(page);
  await goTo(page, "Money");
  const total = async () => {
    const text = await page.locator("body").innerText();
    return Number(/(₹[\d,.]+)\s+of\s+₹[\d,.]+\s+budget/.exec(text)?.[1].replace(/[₹,]/g, ""));
  };
  await expect.poll(total).toBeGreaterThan(0);
  const before = await total();
  await page.getByLabel("Amount", { exact: true }).fill("120");
  await page.getByLabel("What was it").fill("Test lunch");
  await page.getByRole("button", { name: "Log", exact: true }).click();
  await expect.poll(total).toBe(before + 120);
});

test("the day rolls over at midnight", async ({ page }) => {
  await page.clock.install({ time: new Date(2027, 2, 10, 23, 59, 30) });
  await open(page);
  expect((await saved(page)).currentDate).toBe("2027-03-10");
  await page.clock.fastForward("02:00");
  await expect.poll(async () => (await saved(page)).currentDate).toBe("2027-03-11");
  const state = await saved(page);
  expect(state.days["2027-03-10"]).toBeDefined();
  expect(state.waterGlasses).toBe(0);
  // The hero holds a long date for wide screens and a short one for phones; only one is shown.
  await expect(page.getByText(/11 Mar/i).filter({ visible: true }).first()).toBeVisible();
});

test("Reset clears my changes and Undo brings them back", async ({ page }) => {
  await open(page);
  const field = page.getByLabel("New task");
  await field.fill("Keep me");
  await field.press("Enter");
  const titles = async () => (await saved(page)).tasks.map((t: { title: string }) => t.title);
  await expect.poll(titles).toContain("Keep me");

  await page.getByRole("button", { name: "Reset demo day" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Reset", exact: true }).click();
  await expect.poll(titles).not.toContain("Keep me");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(titles).toContain("Keep me");
});

test("the command palette works from the keyboard", async ({ page }) => {
  await open(page);
  await page.keyboard.press("ControlOrMeta+k");
  const input = page.getByRole("combobox", { name: "Search and commands" });
  await expect(input).toBeFocused();
  const selected = page.getByRole("listbox", { name: "Results" }).getByRole("option", { selected: true });
  await expect(selected).toHaveText("Today");
  await input.press("ArrowDown");
  await expect(selected).toHaveText("Calendar");
  await input.press("End");
  await expect(selected).not.toHaveText("Today");
  await input.press("ArrowDown"); // wraps to the top
  await expect(selected).toHaveText("Today");
  await input.press("ArrowUp");
  await input.press("Home");
  await expect(selected).toHaveCount(1);
  await input.fill("money");
  await input.press("Enter");
  await expect(input).toHaveCount(0);
  await expect(page.getByLabel("What was it")).toBeVisible();

  await page.keyboard.press("ControlOrMeta+k");
  await input.fill("swim 6pm");
  await expect(selected).toContainText("Add “swim 6pm”");
  await input.press("Enter");
  await expect
    .poll(async () => (await saved(page)).calendarEvents.find((e: { title: string }) => e.title === "swim"))
    .toMatchObject({ time: "18:00" });
});

test("dark mode switches and is remembered", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-theme", "dark");
  await expect.poll(async () => (await saved(page)).theme).toBe("dark");
  await page.reload();
  await ready(page);
  await expect(page.locator("body")).toHaveAttribute("data-theme", "dark");
});
