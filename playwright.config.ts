import { defineConfig } from "@playwright/test";

/**
 * Runs against a server that is already up (`next build && next start -p 3217`).
 * With E2E_SIGNED_IN=1 it runs e2e/signedin against the second build instead;
 * see e2e/signedin-helpers.ts.
 */
const signedIn = process.env.E2E_SIGNED_IN === "1";

export default defineConfig({
  testDir: signedIn ? "./e2e/signedin" : "./e2e",
  // Those need the build without Firebase, so the ordinary run leaves them out
  testIgnore: signedIn ? [] : "**/signedin/**",
  outputDir: "./scratch/e2e-results",
  fullyParallel: true,
  workers: 3,
  timeout: 30_000,
  expect: { timeout: 4_000 },
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_URL || `http://localhost:${signedIn ? 3227 : 3217}`,
    channel: "chrome", // the installed Chrome, nothing to download
    headless: true,
    viewport: { width: 1440, height: 900 },
    actionTimeout: 6_000,
    // Tests watch and stub the network, which a worker would hide from them. pwa.spec.ts allows it.
    serviceWorkers: "block",
    screenshot: "only-on-failure",
  },
});
