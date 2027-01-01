/**
 * Browser tests as a signed-in person, without Google or Firebase.
 *
 * They need their own production build: one with an empty
 * NEXT_PUBLIC_FIREBASE_API_KEY, which therefore cannot ask anyone who is signed
 * in and shows the account copy it finds in storage. It goes to its own folder,
 * scratch/.next-signedin, so nothing of it is ever deployed.
 *
 *   npm run e2e:signedin:serve     # build, then serve on http://localhost:3227
 *   npm run test:e2e:signedin      # in another terminal: runs e2e/signedin/
 *
 * Specs in e2e/signedin/ import `test` from ../helpers (it fails on any console
 * error) and open the app with `openAccount`. The sync line reads "Connect to
 * the internet to sync." in this build; nothing is ever sent.
 */
import { expect, type Page } from "@playwright/test";
import { userKey } from "../src/lib/cloud/copy";
import { toDocs } from "../src/lib/cloud/shape";
import { toKey } from "../src/lib/dates";
import { createEmptyState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";

export const UID = "e2e-user";
export const ACCOUNT_KEY = userKey(UID);

/** What a browser holds for someone signed in, their copy agreed with the server. */
export function accountStorage(state: PlannerState, name = "Test Person"): [string, string][] {
  const copy = { state, base: toDocs(state), cursor: { days: null, data: null }, inFlight: {}, device: "e2edevice" };
  return [
    ["dayfold_signed_in", "1"],
    ["dayfold_name", name],
    ["dayfold_last_uid", UID],
    [ACCOUNT_KEY, JSON.stringify(copy)],
  ];
}

/** Resolves once this window has read its planner and drawn it. */
export const loaded = (page: Page) => expect(page.locator(".dl:not([data-settling])")).toBeVisible();

/**
 * Opens the app as a real account, empty unless `state` is given. The seed goes in
 * once per browser context: a reload, or a second window, keeps what was saved.
 */
export async function openAccount(page: Page, state: PlannerState = createEmptyState(toKey(new Date())), path = "/") {
  await page.addInitScript(
    ([key, entries]) => {
      if (window.localStorage.getItem(key) !== null) return;
      for (const [k, v] of entries) window.localStorage.setItem(k, v);
    },
    [ACCOUNT_KEY, accountStorage(state)] as const,
  );
  await page.goto(path);
  await loaded(page);
}

/** The account's saved planner. */
export const savedAccount = (page: Page): Promise<PlannerState | null> =>
  page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) ?? "null")?.state ?? null, ACCOUNT_KEY);
