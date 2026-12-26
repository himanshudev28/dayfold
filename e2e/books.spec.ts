import { resolve } from "node:path";
import { build } from "esbuild";
import type { Page } from "@playwright/test";
import { asFile, makePdf } from "./pdf-fixtures";
import { expect, goTo, open, saved, settle, test } from "./helpers";

const shelf = (page: Page) => page.getByTestId("shelf");
const addDialog = (page: Page) => page.getByRole("dialog", { name: "Add a book" });
const reader = (page: Page) => page.getByRole("dialog", { name: /^Reading / });
const drawn = (page: Page, n: number) => reader(page).locator(`[data-page="${n}"] canvas[data-drawn]`);

async function library(page: Page) {
  await open(page);
  await goTo(page, "Library");
  await expect(shelf(page)).toBeVisible();
}

async function add(page: Page, file: ReturnType<typeof asFile>, where = "Reading now") {
  await shelf(page).getByRole("button", { name: "Add book" }).click();
  await addDialog(page).getByLabel("PDF file").setInputFiles(file);
  await expect(addDialog(page).getByLabel("Pages")).not.toHaveValue("");
  await addDialog(page).getByRole("button", { name: where }).click();
  await addDialog(page).getByRole("button", { name: "Add book" }).click();
  await expect(addDialog(page)).toHaveCount(0);
}

const bookByTitle = async (page: Page, title: string) => {
  const state = await saved(page);
  return state.books.find((b: { title: string }) => b.title === title);
};

/** What is in the device's file store. */
const stored = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ owner: string; hash: string; removedAt?: number; blob: boolean }[]>((done) => {
        const request = indexedDB.open("dayfold_books");
        request.onsuccess = () => {
          const tx = request.result.transaction(["meta", "files"]);
          const meta = tx.objectStore("meta").getAll();
          const keys = tx.objectStore("files").getAllKeys();
          tx.oncomplete = () => {
            request.result.close();
            done(meta.result.map((m) => ({ ...m, blob: keys.result.includes(`${m.owner}/${m.hash}`) })));
          };
        };
      }),
  );

const small = () => asFile("small.pdf", makePdf({ pages: 3, title: "The Small Book", author: "A. Writer" }));

test("a guest downloads no PDF code until a PDF is chosen", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => asked.push(r.url()));
  await library(page);
  await page.waitForTimeout(2500); // idle preloading of the views
  await shelf(page).getByRole("button", { name: "Add book" }).click();
  expect(asked.filter((u) => u.includes("/pdfjs/"))).toEqual([]);
  expect(await page.evaluate(() => indexedDB.databases().then((d) => d.map((x) => x.name)))).not.toContain("dayfold_books");
});

test("add a PDF, read it, and find the page again after a reload", async ({ page }) => {
  await library(page);
  await shelf(page).getByRole("button", { name: "Add book" }).click();
  await addDialog(page).getByLabel("PDF file").setInputFiles(small());
  await expect(addDialog(page).getByLabel("Title")).toHaveValue("The Small Book");
  await expect(addDialog(page).getByLabel("Author")).toHaveValue("A. Writer");
  await expect(addDialog(page).getByLabel("Pages")).toHaveValue("3");
  await addDialog(page).getByRole("button", { name: "Reading now" }).click();
  await addDialog(page).getByRole("button", { name: "Add book" }).click();
  await expect(page.getByRole("heading", { name: "The Small Book" })).toBeVisible();
  await expect(page.getByRole("img", { name: "The Small Book cover" })).toHaveAttribute("src", /^data:image\/jpeg/);
  expect(await stored(page)).toMatchObject([{ owner: "guest", blob: true }]);

  await page.getByRole("button", { name: "Read", exact: true }).click();
  await expect(drawn(page, 1)).toBeVisible();
  await expect(reader(page).locator('[data-page="1"] .dl-textlayer')).toContainText("Page 1 of the test book");
  await page.keyboard.press("ArrowRight");
  await expect(drawn(page, 2)).toBeVisible();
  await expect.poll(async () => (await bookByTitle(page, "The Small Book"))?.currentPage).toBe(2);
  await reader(page).getByRole("button", { name: "Next page" }).click();
  await expect(reader(page).getByRole("button", { name: "Finish book" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(reader(page)).toHaveCount(0);
  await settle(page);

  await page.reload();
  await goTo(page, "Library");
  await page.getByRole("button", { name: "Read", exact: true }).click();
  await expect(reader(page).getByLabel("Go to page")).toHaveValue("3");
  await reader(page).getByRole("button", { name: "Finish book" }).click();
  await expect.poll(async () => (await bookByTitle(page, "The Small Book"))?.status).toBe("read");
  await page.goBack().catch(() => {});
});

test("300 pages: jumping does not count, only few pages are drawn, Back closes", async ({ page }) => {
  await library(page);
  await add(page, asFile("long.pdf", makePdf({ pages: 300, title: "Long One" })));
  await page.getByRole("button", { name: "Read", exact: true }).click();
  await expect(drawn(page, 1)).toBeVisible();
  const field = reader(page).getByLabel("Go to page");
  await field.fill("250");
  await field.press("Enter");
  await expect(drawn(page, 250)).toBeVisible();
  await field.blur();
  await page.keyboard.press("ArrowRight");
  await expect(drawn(page, 251)).toBeVisible();
  await settle(page);
  expect((await bookByTitle(page, "Long One")).currentPage).toBe(0);
  await expect(reader(page).locator("canvas")).toHaveCount(3);

  await reader(page).getByRole("button", { name: "Zoom in" }).click();
  await expect(reader(page).getByText("125%")).toBeVisible();
  await reader(page).getByRole("button", { name: "Fit width" }).click();
  await reader(page).getByRole("button", { name: "I've read up to here" }).click();
  await expect.poll(async () => (await bookByTitle(page, "Long One")).currentPage).toBe(251);
  await page.goBack();
  await expect(reader(page)).toHaveCount(0);
});

test("a file that is not a PDF, and a protected one", async ({ page }) => {
  await library(page);
  await shelf(page).getByRole("button", { name: "Add book" }).click();
  const input = addDialog(page).getByLabel("PDF file");
  await input.setInputFiles(asFile("fake.pdf", Buffer.from("just some text")));
  await expect(addDialog(page).getByRole("alert")).toHaveText("This is not a PDF file.");

  await input.setInputFiles(asFile("locked.pdf", makePdf({ pages: 2, title: "Secret", password: "open sesame" })));
  await expect(addDialog(page).getByRole("alert")).toContainText("protected");
  await addDialog(page).getByLabel("PDF password").fill("wrong");
  await addDialog(page).getByRole("button", { name: "Open" }).click();
  await expect(addDialog(page).getByRole("alert")).toContainText("does not open");
  await addDialog(page).getByLabel("PDF password").fill("open sesame");
  await addDialog(page).getByRole("button", { name: "Open" }).click();
  await expect(addDialog(page).getByLabel("Title")).toHaveValue("Secret");
  await addDialog(page).getByRole("button", { name: "Reading now" }).click();
  await addDialog(page).getByRole("button", { name: "Add book" }).click();
  await page.getByRole("button", { name: "Read", exact: true }).click();
  await reader(page).getByLabel("PDF password").fill("open sesame");
  await reader(page).getByRole("button", { name: "Open" }).click();
  await expect(drawn(page, 1)).toBeVisible();
});

test("a book without a file, and a file dropped on the shelf", async ({ page }) => {
  await library(page);
  await shelf(page).getByRole("button", { name: "Add book" }).click();
  await addDialog(page).getByLabel("Title").fill("Paper copy");
  await addDialog(page).getByLabel("Pages").fill("210");
  await addDialog(page).getByRole("button", { name: "Add book" }).click();
  await expect.poll(() => bookByTitle(page, "Paper copy")).toMatchObject({ pages: 210, status: "want" });

  const bytes = [...makePdf({ title: "Dropped" })];
  const data = await page.evaluateHandle((raw) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(raw)], "dropped.pdf", { type: "application/pdf" }));
    return transfer;
  }, bytes);
  await shelf(page).dispatchEvent("drop", { dataTransfer: data });
  await expect(addDialog(page).getByLabel("Title")).toHaveValue("Dropped");
});

test("delete asks first, undo brings book and file back, otherwise the file goes", async ({ page }) => {
  await library(page);
  await add(page, small());
  const confirm = page.getByRole("alertdialog", { name: "Delete this book?" });
  const remove = () => page.getByRole("button", { name: "Delete The Small Book" }).click();

  await remove();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  expect(await bookByTitle(page, "The Small Book")).toBeTruthy();

  await remove();
  await confirm.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("button", { name: "The Small Book by A. Writer" })).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "The Small Book by A. Writer" })).toBeVisible();
  await expect.poll(async () => (await stored(page)).map((f) => Boolean(f.removedAt))).toEqual([false]);
  await expect(page.getByRole("button", { name: "Read", exact: true })).toBeVisible();

  await remove();
  await confirm.getByRole("button", { name: "Delete" }).click();
  await expect.poll(async () => (await stored(page)).length, { timeout: 20_000 }).toBe(0);
});

test("a page closed before the undo time still loses the file on the next start", async ({ page }) => {
  await library(page);
  await add(page, small());
  await page.getByRole("button", { name: "Delete The Small Book" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await settle(page);
  // As if the delete had happened over a minute ago: no tab can still be offering Undo
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        const request = indexedDB.open("dayfold_books");
        request.onsuccess = () => {
          const tx = request.result.transaction("meta", "readwrite");
          tx.objectStore("meta").openCursor().onsuccess = (e) => {
            const cursor = (e.target as IDBRequest<IDBCursorWithValue | null>).result;
            if (cursor) cursor.update({ ...cursor.value, removedAt: cursor.value.removedAt - 61_000 });
          };
          tx.oncomplete = () => {
            request.result.close();
            done();
          };
        };
      }),
  );
  await page.reload();
  await expect.poll(async () => (await stored(page)).length).toBe(0);
  expect(await bookByTitle(page, "The Small Book")).toBeUndefined();
});

test("every book can be deleted, demo ones too, and the pages cope", async ({ page }) => {
  test.slow();
  await library(page);
  const spines = () => shelf(page).getByRole("button", { name: / by / });
  while (await spines().count()) {
    await spines().first().click();
    await page.getByRole("button", { name: "Delete book" }).click();
    const before = await spines().count();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await expect(spines()).toHaveCount(before - 1);
  }
  await expect(page.getByText("No book yet").first()).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/NaN|\$/);
  await goTo(page, "Today");
  await expect(page.getByText("No book yet").first()).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/NaN|\$/);
});

test("a book from another device asks for its file, and checks which one it gets", async ({ page }) => {
  await library(page);
  await add(page, small());
  // Another account's copy of the same file is not this person's
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        const request = indexedDB.open("dayfold_books");
        request.onsuccess = () => {
          const tx = request.result.transaction(["meta", "files"], "readwrite");
          const meta = tx.objectStore("meta");
          meta.getAll().onsuccess = (e) => {
            const [mine] = (e.target as IDBRequest).result;
            meta.put({ ...mine, owner: "someone-else" }, `someone-else/${mine.hash}`);
            meta.delete(`guest/${mine.hash}`);
          };
          tx.oncomplete = () => done();
        };
      }),
  );
  await page.reload();
  await goTo(page, "Library");
  await expect(page.getByText("This PDF is on your other device. Add it here to read.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Read", exact: true })).toHaveCount(0);

  const picker = page.getByLabel("PDF for The Small Book");
  await picker.setInputFiles(asFile("other.pdf", makePdf({ pages: 5, title: "Other" })));
  const ask = page.getByRole("alertdialog", { name: "This is a different file" });
  await ask.getByRole("button", { name: "Cancel" }).click();
  await picker.setInputFiles(small());
  await expect(page.getByRole("button", { name: "Read", exact: true })).toBeVisible();
});

test("signing out removes only that user's files, and bringing a planner copies them", async ({ page }) => {
  await library(page);
  const out = await build({ entryPoints: [resolve("src/lib/books/db.ts")], bundle: true, write: false, format: "iife", globalName: "booksDb" });
  await page.addScriptTag({ content: out.outputFiles[0].text });
  const result = await page.evaluate(async () => {
    const db = (window as unknown as { booksDb: typeof import("../src/lib/books/db") }).booksDb;
    await db.saveFile({ owner: "guest", hash: "a", size: 1 }, new Blob(["g"]));
    await db.copyFiles("guest", "uid1", ["a"]);
    await db.saveFile({ owner: "uid2", hash: "b", size: 1 }, new Blob(["u"]));
    const counts = [await db.countFiles("uid1"), await db.countFiles("uid2")];
    await db.removeOwner("uid1");
    return { counts, left: (await db.listFiles()).map((f) => `${f.owner}/${f.hash}`), gone: (await db.getFile("uid1", "a")) ?? null };
  });
  expect(result).toEqual({ counts: [1, 1], left: ["guest/a", "uid2/b"], gone: null });
});

test("on a phone: add, read by swipe and tap, delete", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await open(page);
  await page.goto("/#library");
  await add(page, asFile("phone.pdf", makePdf({ pages: 5, title: "Pocket" })));
  await page.getByRole("button", { name: "Read", exact: true }).tap();
  await expect(drawn(page, 1)).toBeVisible();
  const box = (await page.getByTestId("reader-pages").boundingBox())!;
  await page.touchscreen.tap(box.x + box.width - 20, box.y + 200);
  await expect(drawn(page, 2)).toBeVisible();

  const cdp = await context.newCDPSession(page);
  const touch = (type: string, x?: number) =>
    cdp.send("Input.dispatchTouchEvent", { type: type as "touchStart", touchPoints: x === undefined ? [] : [{ x, y: box.y + 200 }] });
  await touch("touchStart", 300);
  for (const x of [260, 200, 140, 90]) await touch("touchMove", x);
  await touch("touchEnd");
  await expect(drawn(page, 3)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await reader(page).getByRole("button", { name: "Back to the shelf" }).tap();
  await page.getByRole("button", { name: "Delete Pocket" }).first().tap();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).tap();
  await expect(page.getByRole("button", { name: "Delete Pocket" })).toHaveCount(0);
  expect(errors).toEqual([]);
  await context.close();
});
