import type { Page } from "@playwright/test";
import { expect, test } from "../helpers";
import { openAccount, savedAccount } from "../signedin-helpers";

const morning = () => {
  const at = new Date();
  at.setHours(10, 0, 0, 0);
  return at;
};

async function openEmpty(page: Page) {
  await page.clock.install({ time: morning() });
  await openAccount(page, undefined, "/#practice");
  await expect(page.getByRole("heading", { name: "Practice", level: 1 })).toBeVisible();
}

async function addMove(page: Page, name: string, unit: "s" | "r", amount: string, sets = "1", rest = "0") {
  const form = page.getByRole("form", { name: "Add a move" });
  await form.getByLabel("New move").fill(name);
  await form.getByLabel("Counted in").selectOption(unit);
  await form.getByLabel(unit === "s" ? "Seconds" : "Reps", { exact: true }).fill(amount);
  await form.getByLabel("Sets").fill(sets);
  await form.getByLabel("Rest (sec)").fill(rest);
  await form.getByRole("button", { name: "Add move" }).click();
}

const blocks = async (page: Page) => (await savedAccount(page))?.blocks ?? [];

test("an empty account writes a routine, puts it on the day and plays it by keyboard", async ({ page }) => {
  await openEmpty(page);
  await expect(page.getByRole("heading", { name: "Your yoga routine is empty" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Practice history" })).toContainText("Nothing finished yet");

  await page.getByRole("button", { name: "Add a move" }).click();
  await addMove(page, "Bridge", "s", "3", "1", "2");
  await addMove(page, "Lion", "r", "5");
  await addMove(page, "Extra", "s", "20");
  await page.getByRole("button", { name: "Move Lion up" }).click();
  await page.getByRole("button", { name: "Delete Extra" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Delete Extra" })).toBeVisible();
  await page.getByRole("button", { name: "Delete Extra" }).click();
  await page.getByRole("button", { name: "Move Lion down" }).click();
  const first = page.locator("[data-row]").first();
  await first.getByLabel("Move 1").fill("Bridge pose");
  await first.getByLabel("Move 1").press("Enter");
  await page.getByRole("button", { name: "Done editing" }).click();
  await expect(page.getByRole("list", { name: "Yoga moves" }).getByRole("heading")).toHaveText(["1. Bridge pose", "2. Lion"]);

  await page.getByRole("button", { name: "Put it on my day" }).click();
  await expect(page.getByRole("button", { name: "On your day at 10:00" })).toBeVisible();

  await page.getByRole("button", { name: "Start yoga" }).click();
  const player = page.getByRole("dialog", { name: "Yoga player" });
  await expect(player.getByRole("heading", { name: "Bridge pose" })).toBeVisible();
  await page.keyboard.press("Space");
  await expect(player.getByRole("button", { name: "Resume" })).toBeVisible();

  // A reload picks the paused session up where it was
  await page.reload();
  await expect(player.getByRole("button", { name: "Resume" })).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press("Space");
  await expect(player.getByRole("button", { name: "Pause" })).toBeVisible();

  // The timer runs into the rest and on to the counted move, which waits
  await expect(player.getByRole("heading", { name: "Lion" })).toBeVisible({ timeout: 15_000 });
  await expect(player.getByRole("button", { name: "Count a rep: 0 of 5" })).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press("ArrowLeft");
  await expect(player.getByRole("heading", { name: "Bridge pose" })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await player.getByRole("button", { name: "Count a rep: 0 of 5" }).click();
  await page.keyboard.press("ArrowRight");
  await expect(player.getByRole("heading", { name: "Yoga done" })).toBeVisible();
  await expect.poll(async () => (await blocks(page)).map((b) => [b.title, b.done ?? false])).toEqual([["Yoga practice", true]]);

  await player.getByRole("button", { name: "See it on Today" }).click();
  await expect(page.getByRole("main").getByRole("button", { name: /^Yoga practice, .* done/ })).toBeVisible();
});

test("the gym starter is the one gym list, and a finished session with nothing planned adds a done block", async ({ page }) => {
  await openEmpty(page);
  await page.getByRole("button", { name: "Routine: Yoga" }).press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Routine: Gym" })).toBeFocused();
  await page.getByRole("button", { name: "Use the starter routine" }).click();
  await expect(page.getByRole("list", { name: "Gym moves" }).getByRole("heading")).toHaveCount(8);
  await expect.poll(async () => (await savedAccount(page))!.exercises.length).toBe(8);

  await page.getByRole("button", { name: "Start gym" }).click();
  const player = page.getByRole("dialog", { name: "Gym player" });
  await page.keyboard.press("Escape");
  await expect(player).toHaveCount(0);
  await expect(page.getByText("Gym is paused.")).toBeVisible();
  await page.getByRole("button", { name: "Resume" }).click();
  for (let i = 0; i < 40 && (await player.getByRole("heading", { name: "Gym done" }).count()) === 0; i++) {
    await page.keyboard.press("ArrowRight");
  }
  await expect(player.getByRole("heading", { name: "Gym done" })).toBeVisible();
  await expect.poll(async () => (await blocks(page)).map((b) => [b.title, b.done])).toEqual([["Gym workout", true]]);
  await player.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("region", { name: "Practice history" })).toContainText("1 practice in all");

  await page.getByRole("navigation", { name: "Primary" }).getByRole("button", { name: "Health", exact: true }).click();
  await expect(page.getByRole("main").getByText("Lat pulldown")).toBeVisible();
});

test("phone, dark and reduced motion: every tab is 44px, nothing spills, breathing counts", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await openEmpty(page);
  const bar = page.getByRole("navigation", { name: "Mobile navigation" });
  for (const button of await bar.getByRole("button").all()) {
    const box = (await button.boundingBox())!;
    expect(Math.round(box.width)).toBeGreaterThanOrEqual(44);
    expect(Math.round(box.height)).toBeGreaterThanOrEqual(44);
  }
  await page.getByRole("button", { name: "Start breathing" }).click();
  await expect(page.getByText(/Breathe in\s+\d/)).toBeVisible();
  await page.getByRole("button", { name: "Use the starter routine" }).click();
  await page.getByRole("button", { name: "Edit routine" }).click();
  expect(await page.evaluate(() => document.querySelector("main")!.scrollWidth - document.querySelector("main")!.clientWidth)).toBe(0);
});
