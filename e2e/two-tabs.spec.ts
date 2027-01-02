import { twoTabs } from "../tests/helpers/twoTabs";
import { expect, open, quickAdd, saved, test } from "./helpers";

test("what one window adds shows in the other", async ({ page, consoleErrors }) => {
  await open(page);
  const [a, b] = await twoTabs(page, consoleErrors);

  await a.bringToFront();
  await quickAdd(a, "Typed in the first window");
  await expect(b.getByText("Typed in the first window").first()).toBeVisible();

  await b.bringToFront();
  await quickAdd(b, "Typed in the second window");
  await expect(a.getByText("Typed in the second window").first()).toBeVisible();

  const titles = (await saved(a)).tasks.map((t: { title: string }) => t.title);
  expect(titles).toEqual(expect.arrayContaining(["Typed in the first window", "Typed in the second window"]));
});
