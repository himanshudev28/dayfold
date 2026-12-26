import { expect, open, test } from "./helpers";

test("the scene follows the clock, and a picked one is only a preview", async ({ page }) => {
  await page.clock.install({ time: new Date(2027, 2, 10, 20, 0) });
  await open(page);
  const scene = (name: string) => page.getByRole("button", { name, exact: true });
  await expect(scene("Dusk (now)")).toHaveAttribute("aria-pressed", "true");

  await scene("Dawn").click();
  await expect(scene("Dawn")).toHaveAttribute("aria-pressed", "true");

  await page.clock.fastForward("31:00"); // 20:31
  await expect(scene("Night (now)")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Good evening");
});
