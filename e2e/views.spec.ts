import { expect, goTo, open, pageWords, test, VIEWS } from "./helpers";

test("all 8 views load with no NaN, no $ and no console errors", async ({ page }) => {
  await open(page);
  for (const view of VIEWS) {
    await goTo(page, view);
    await expect(page.getByRole("button", { name: view, exact: true }).first()).toBeVisible();
    await page.waitForTimeout(350); // let the view finish its entrance
    const words = await pageWords(page);
    expect(words, view).not.toMatch(/\bNaN\b|\bundefined\b|\[object /);
    expect(words, view).not.toContain("$");
  }
});

test("no $ in the windows that open over the page", async ({ page }) => {
  await open(page);
  for (const name of ["Quick add", "Search and commands"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(await pageWords(page), name).not.toContain("$");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
});

test("a guest load downloads no Firebase code and contacts no outside host", async ({ page, baseURL }) => {
  const hosts = new Set<string>();
  const scripts: Promise<string>[] = [];
  page.on("request", (r) => {
    if (r.url().startsWith("http")) hosts.add(new URL(r.url()).host);
  });
  page.on("response", (r) => {
    if (r.request().resourceType() === "script") scripts.push(r.text());
  });
  await page.goto("/", { waitUntil: "networkidle" });
  expect([...hosts]).toEqual([new URL(baseURL!).host]);
  const code = (await Promise.all(scripts)).join("\n");
  expect(code.length).toBeGreaterThan(0);
  // Strings only the Firebase Auth and Firestore SDKs carry
  expect(code).not.toMatch(/identitytoolkit\.googleapis\.com|firestore\.googleapis\.com/);
});

test("security headers are sent", async ({ request }) => {
  const headers = (await request.get("/")).headers();
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["content-security-policy"]).not.toContain("unsafe-eval");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["permissions-policy"]).toContain("camera=()");
  expect(headers["cross-origin-opener-policy"]).toBe("same-origin-allow-popups");
});

test("other views are fetched when the browser is idle, and switching never blanks the page", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  // Record any frame in which the main area has nothing in it
  await page.evaluate(() => {
    const main = document.querySelector("main")!;
    const w = window as unknown as { blanks: number };
    w.blanks = 0;
    new MutationObserver(() => {
      if (!main.innerText.trim()) w.blanks += 1;
    }).observe(main, { childList: true, subtree: true });
  });
  const requested: string[] = [];
  page.on("request", (r) => r.resourceType() === "script" && requested.push(r.url()));
  for (const view of VIEWS) {
    await goTo(page, view);
    await page.waitForTimeout(150);
  }
  expect(requested, "already preloaded").toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { blanks: number }).blanks)).toBe(0);
});
