import { twoTabs } from "../../tests/helpers/twoTabs";
import { test } from "../helpers";
import { openAccount, savedAccount } from "../signedin-helpers";
import { tapInTurns } from "../two-windows-helpers";

test.setTimeout(90_000);

test("every tap in two windows of an account counts once, and one goes on when the other is closed", async ({ page, consoleErrors }) => {
  await openAccount(page);
  await tapInTurns(await twoTabs(page, consoleErrors), savedAccount);
});
