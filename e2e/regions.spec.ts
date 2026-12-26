import { expect, open, test, VIEWS, goTo } from "./helpers";

/* The page is built on a server in another region. The first draw must not depend
   on where the visitor is, or React throws the built page away (error #418). */
for (const [locale, timezoneId] of [
  ["en-US", "America/New_York"],
  ["en-IN", "Asia/Kolkata"],
  ["de-DE", "Europe/Berlin"],
  ["en-GB", "UTC"],
] as const) {
  test.describe(`${locale}, ${timezoneId}`, () => {
    test.use({ locale, timezoneId });
    test("opens without a mismatch", async ({ page, consoleErrors }) => {
      await open(page);
      for (const view of VIEWS) await goTo(page, view);
      expect(consoleErrors).toEqual([]);
    });
  });
}
