import { resolve } from "node:path";
import { build } from "esbuild";
import type { Page } from "@playwright/test";
import { asFile, makePdf } from "./pdf-fixtures";
import { expect, goTo, open, saved, settle, STORAGE_KEY, test } from "./helpers";

const TITLE = "The Small Book";
const small = () => asFile("small.pdf", makePdf({ pages: 6, title: TITLE, author: "A. Writer" }));
const shelf = (page: Page) => page.getByTestId("shelf");
const reader = (page: Page) => page.getByRole("dialog", { name: /^Reading / });
const addDialog = (page: Page) => page.getByRole("dialog", { name: "Add a book" });
const read = (page: Page) => page.getByRole("button", { name: "Read", exact: true });
const elsewhere = (page: Page) => page.getByText("This PDF is on your other device. Add it here to read.");

async function library(page: Page) {
  await open(page);
  await goTo(page, "Library");
  await expect(shelf(page)).toBeVisible();
}
async function add(page: Page) {
  await shelf(page).getByRole("button", { name: "Add book" }).click();
  await addDialog(page).getByLabel("PDF file").setInputFiles(small());
  await expect(addDialog(page).getByLabel("Pages")).not.toHaveValue("");
  await addDialog(page).getByRole("button", { name: "Reading now" }).click();
  await addDialog(page).getByRole("button", { name: "Add book" }).click();
  await expect(addDialog(page)).toHaveCount(0);
  await expect(read(page)).toBeVisible();
}
async function remove(page: Page) {
  await page.getByRole("button", { name: `Delete ${TITLE}` }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
}
const files = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ owner: string; removedAt?: number }[]>((done) => {
        const request = indexedDB.open("dayfold_books");
        request.onsuccess = () => {
          const all = request.result.transaction("meta").objectStore("meta").getAll();
          all.onsuccess = () => {
            request.result.close();
            done(all.result);
          };
        };
      }),
  );

test("another tab opening does not take away a file that Undo can still bring back", async ({ page, context }) => {
  await library(page);
  await add(page);
  await remove(page);
  await settle(page);
  const second = await context.newPage();
  await second.goto("/");
  await second.waitForTimeout(2000);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(read(page)).toBeVisible();
  await expect.poll(async () => (await files(page)).map((f) => Boolean(f.removedAt))).toEqual([false]);
});

test("restoring a backup just after a delete keeps the file", async ({ page }) => {
  await library(page);
  await add(page);
  await settle(page);
  await page.getByRole("button", { name: "Account and sign in" }).first().click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download my data" }).click();
  const backup = await (await download).path();
  await page.getByRole("button", { name: "Close account" }).click();
  await remove(page);
  await page.getByRole("button", { name: "Account and sign in" }).first().click();
  await page.locator('input[accept="application/json,.json"]').setInputFiles(backup);
  await page.getByRole("button", { name: "Restore", exact: true }).click();
  await page.getByRole("button", { name: "Close account" }).click();
  await page.waitForTimeout(12_000); // past the delete's own timer
  await expect(read(page)).toBeVisible();
  expect((await files(page)).map((f) => Boolean(f.removedAt))).toEqual([false]);
});

test("a queued book keeps the pages already read when the current one is finished", async ({ page }) => {
  await library(page);
  await settle(page);
  const next = (await saved(page)).bookQueueIds[0];
  await page.evaluate(
    ([key, id]) => {
      const state = JSON.parse(localStorage.getItem(key)!);
      state.books.find((b: { id: string }) => b.id === id).currentPage = 40;
      localStorage.setItem(key, JSON.stringify(state));
    },
    [STORAGE_KEY, next],
  );
  await page.reload();
  await goTo(page, "Library");
  await page.getByRole("button", { name: "I finished it" }).click();
  await settle(page);
  const after = (await saved(page)).books.find((b: { id: string }) => b.id === next);
  expect(after).toMatchObject({ status: "reading", currentPage: 40 });
});

test("Today's +10 does nothing when no book is being read", async ({ page }) => {
  await library(page);
  await settle(page);
  const title = (await saved(page)).books.find((b: { status: string }) => b.status === "reading").title;
  await page.getByRole("button", { name: `Delete ${title}` }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await goTo(page, "Today");
  await expect(page.getByRole("button", { name: "+10", exact: true })).toBeDisabled();
});

test("the different-file question over the drawer keeps the keyboard to itself", async ({ page }) => {
  await library(page);
  await add(page);
  await settle(page);
  await page.evaluate(() => indexedDB.deleteDatabase("dayfold_books"));
  await page.reload();
  await goTo(page, "Library");
  await page.getByRole("button", { name: `${TITLE} by A. Writer` }).click();
  const drawer = page.getByRole("dialog", { name: TITLE });
  await drawer.getByLabel(`PDF for ${TITLE}`).setInputFiles(asFile("other.pdf", makePdf({ pages: 2, title: "Other" })));
  const ask = page.getByRole("alertdialog", { name: "This is a different file" });
  await expect(ask.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(ask.getByRole("button", { name: "Use this file" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(ask).toHaveCount(0);
  await expect(drawer).toBeVisible();
});

test("a book being saved cannot be cancelled half way", async ({ page }) => {
  await page.addInitScript(() => {
    // A slow disk
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (name: string, version?: number) {
      const request = open.call(this, name, version);
      if (name !== "dayfold_books") return request;
      let handler: ((e: Event) => void) | null = null;
      Object.defineProperty(request, "onsuccess", { set: (fn) => (handler = fn), get: () => handler });
      request.addEventListener("success", (e) => setTimeout(() => handler?.call(request, e), 1500));
      return request;
    };
  });
  await library(page);
  await shelf(page).getByRole("button", { name: "Add book" }).click();
  await addDialog(page).getByLabel("PDF file").setInputFiles(small());
  await expect(addDialog(page).getByLabel("Pages")).not.toHaveValue("");
  await addDialog(page).getByRole("button", { name: "Add book" }).click();
  await expect(addDialog(page).getByRole("button", { name: "Cancel" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(addDialog(page)).toBeVisible();
  await expect(addDialog(page)).toHaveCount(0, { timeout: 10_000 });
});

test("storage that cannot be opened is not called another device", async ({ page }) => {
  await library(page);
  await add(page);
  await settle(page);
  await page.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (name: string, version?: number) {
      if (name === "dayfold_books") throw new DOMException("blocked", "InvalidStateError");
      return open.call(this, name, version);
    };
  });
  await page.reload();
  await goTo(page, "Library");
  await expect(page.getByText("This browser would not open your saved PDFs.")).toBeVisible();
  await expect(elsewhere(page)).toHaveCount(0);
});

test("closing the tab right after turning a page keeps the page", async ({ page }) => {
  await library(page);
  await add(page);
  await read(page).click();
  await expect(reader(page).locator('[data-page="1"] canvas[data-drawn]')).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await page.reload();
  await expect.poll(async () => (await saved(page)).books.find((b: { title: string }) => b.title === TITLE).currentPage).toBe(2);
});

test("a PDF still in the guest planner is offered to the account, not called another device", async ({ page }) => {
  await library(page);
  await add(page);
  await settle(page);
  // Signed in, as far as this device knows, with the sign-in library never answering
  await page.addInitScript((key) => {
    const planner = localStorage.getItem(key);
    if (planner && !localStorage.getItem(`${key}:uid1`)) {
      localStorage.setItem(`${key}:uid1`, JSON.stringify({ state: JSON.parse(planner), base: {} }));
      localStorage.setItem("dayfold_last_uid", "uid1");
      localStorage.setItem("dayfold_signed_in", "1");
    }
  }, STORAGE_KEY);
  // The sign-in library never arrives
  await page.route("**/*.js", async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    if (!body.includes("identitytoolkit")) await route.fulfill({ response, body });
  });
  await page.reload();
  await goTo(page, "Library");
  await expect(page.getByText("This PDF is still in this browser's guest planner.")).toBeVisible();
  await expect(elsewhere(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Use it here" }).click();
  await expect(read(page)).toBeVisible();
  expect((await files(page)).map((f) => f.owner).sort()).toEqual(["guest", "uid1"]);
});

test("copying to an account reports what did not fit and copies the rest", async ({ page }) => {
  await open(page);
  const out = await build({ entryPoints: [resolve("src/lib/books/db.ts")], bundle: true, write: false, format: "iife", globalName: "booksDb" });
  await page.addScriptTag({ content: out.outputFiles[0].text });
  const result = await page.evaluate(async () => {
    const db = (window as unknown as { booksDb: typeof import("../src/lib/books/db") }).booksDb;
    for (const hash of ["a", "b"]) await db.saveFile({ owner: "guest", hash, size: 1 }, new Blob([hash]));
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (key === "uid1/a") throw new DOMException("full", "QuotaExceededError");
      return put.call(this, value, key);
    };
    const failed = await db.copyFiles("guest", "uid1", ["a", "b"]);
    const copied = (await db.listFiles()).filter((f) => f.owner === "uid1").map((f) => f.hash);
    // Nothing half saved for the one that failed
    return { failed, copied, half: Boolean(await db.getFile("uid1", "a")) };
  });
  expect(result).toEqual({ failed: ["a"], copied: ["b"], half: false });
});
