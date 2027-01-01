import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { addBook, finishBook, finishCurrent, finishedDay, fingerprint, looksLikePdf, pagesRead, removeBook, restoreBook, resumeAt } from "../src/lib/books/model";
import { fromDocs, toDocs } from "../src/lib/cloud/shape";
import { validateState } from "../src/lib/persist";
import { createInitialState } from "../src/lib/seed";

const start = () => createInitialState("2027-03-10");
const added = (status: "reading" | "want" = "want") =>
  addBook(start(), { id: "bk-new", title: "My own book", author: "Me", pages: 12, status, fileHash: "abc", fileSize: 9 });

describe("adding", () => {
  it("puts a new book in the pile", () => {
    const state = added();
    expect(state.books.at(-1)).toMatchObject({ id: "bk-new", currentPage: 0, initials: "MO", fileHash: "abc" });
    expect(state.bookQueueIds.at(-1)).toBe("bk-new");
  });
  it("keeps only one book being read", () => {
    expect(added("reading").books.filter((b) => b.status === "reading").map((b) => b.id)).toEqual(["bk-new"]);
  });
  it("survives a save and load", () => {
    const state = added();
    const loaded = validateState(JSON.parse(JSON.stringify(state)), start());
    expect(loaded.lost).toBe(0);
    expect(loaded.state.books.at(-1)).toMatchObject({ fileHash: "abc", fileSize: 9 });
  });
  it("does not call an older save damaged", () => {
    const old = JSON.parse(JSON.stringify(start()));
    delete old.removedBookIds;
    expect(validateState(old, start()).lost).toBe(0);
  });
});

describe("the file", () => {
  it("is recognised by its content, not its name", () => {
    expect(looksLikePdf(Buffer.from("junk\n%PDF-1.7\n"))).toBe(true);
    expect(looksLikePdf(Buffer.from("PK\u0003\u0004 not.pdf"))).toBe(false);
  });
  it("has the SHA-256 of its bytes as fingerprint", async () => {
    const data = new TextEncoder().encode("%PDF-1.4 hello");
    expect(await fingerprint(data.buffer as ArrayBuffer)).toBe(createHash("sha256").update(data).digest("hex"));
  });
});

describe("delete and undo", () => {
  it("removes the book and its place in the pile, and undo puts both back", () => {
    const state = start();
    const id = state.bookQueueIds[1];
    const result = removeBook(state, id)!;
    expect(result.state.books.some((b) => b.id === id)).toBe(false);
    expect(result.state.bookQueueIds).not.toContain(id);
    expect(result.state.removedBookIds).toContain(id);
    const back = restoreBook(result.state, result.removed);
    expect(back.books).toEqual(state.books);
    expect(back.bookQueueIds).toEqual(state.bookQueueIds);
    expect(back.removedBookIds).toEqual([]);
  });
  it("does not leave two books being read after undo", () => {
    const state = start();
    const reading = state.books.find((b) => b.status === "reading")!;
    const result = removeBook(state, reading.id)!;
    const busy = addBook(result.state, { id: "n", title: "Next", author: "", pages: 5, status: "reading" });
    expect(restoreBook(busy, result.removed).books.filter((b) => b.status === "reading")).toHaveLength(1);
  });
  it("stays deleted when another device's copy still has the book", () => {
    const state = start();
    const id = state.bookQueueIds[0];
    const docs = toDocs(removeBook(state, id)!.state);
    // The other device turned a page meanwhile, so the merge kept its item
    const theirs = toDocs(state);
    const library = docs["data/library"] as { books: { items: Record<string, unknown>; order: string[] }; queue: unknown };
    library.books.items[id] = (theirs["data/library"] as typeof library).books.items[id];
    library.books.order.push(id);
    const merged = fromDocs(docs, state);
    expect(merged.books.some((b) => b.id === id)).toBe(false);
    expect(merged.bookQueueIds).not.toContain(id);
    expect(merged.removedBookIds).toEqual([id]);
  });
  it("adds nothing to the library document until a book is deleted", () => {
    expect(toDocs(start())["data/library"]).not.toHaveProperty("removedBooks");
    expect(fromDocs(toDocs(start()), start()).removedBookIds).toBeUndefined();
  });
  it("remembers a bounded number of deleted books", () => {
    const state = { ...start(), removedBookIds: Array.from({ length: 200 }, (_, i) => `old${i}`) };
    const next = removeBook(state, state.books[0].id)!.state;
    expect(next.removedBookIds).toHaveLength(200);
    expect(next.removedBookIds!.at(-1)).toBe(state.books[0].id);
  });
});

describe("progress", () => {
  it("counts reading on, one page after another", () => {
    let read = 0;
    for (const to of [2, 3, 4]) read = pagesRead(read, to - 1, to);
    expect(read).toBe(4);
  });
  it("is not inflated by jumping about", () => {
    expect(pagesRead(4, 4, 900)).toBe(4);
    expect(pagesRead(4, 900, 901)).toBe(4);
    expect(pagesRead(40, 3, 4)).toBe(40);
  });
  it("opens where you stopped, or further if more was read elsewhere", () => {
    expect(resumeAt(300, 40, 5, 40)).toBe(5);
    expect(resumeAt(300, 90, 41, 40)).toBe(90);
    expect(resumeAt(300, 0)).toBe(1);
    expect(resumeAt(10, 40)).toBe(10);
  });
  it("finishing the current book leaves the next one at the page it was on", () => {
    const state = start();
    const id = state.bookQueueIds[0];
    const readAhead = { ...state, books: state.books.map((b) => (b.id === id ? { ...b, currentPage: 40 } : b)) };
    const next = finishCurrent(readAhead);
    expect(next.books.find((b) => b.id === id)).toMatchObject({ status: "reading", currentPage: 40 });
    expect(next.bookQueueIds).not.toContain(id);
  });
  it("finishing a book takes it off the pile", () => {
    const state = start();
    const id = state.bookQueueIds[0];
    const done = finishBook(state, id);
    expect(done.books.find((b) => b.id === id)).toMatchObject({ status: "read" });
    expect(done.bookQueueIds).not.toContain(id);
  });
});

describe("the day named on a seeded finished book", () => {
  const named = (today: string) => {
    const state = createInitialState(today);
    return state.books.filter((b) => b.status === "read").map((b) => finishedDay(state, b, true));
  };
  it("is never in a year before the demo's, where it would not count", () => {
    expect(named("2027-01-01").filter(Boolean)).toEqual([]);
    const spring = named("2027-03-15").filter(Boolean);
    expect(spring.length).toBeGreaterThan(0);
    expect(spring.every((day) => day!.startsWith("2027-"))).toBe(true);
    expect(named("2027-12-20").every((day) => day?.startsWith("2027-"))).toBe(true);
  });
});

describe("the self-hosted pdf.js files", () => {
  const same = (served: string, installed: string) =>
    expect(readFileSync(served).equals(readFileSync(installed)), `${served} is out of date`).toBe(true);
  it("match the installed package", () => {
    same("public/pdfjs/pdf.worker.min.mjs", "node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs");
    for (const dir of ["cmaps", "standard_fonts", "wasm"]) {
      for (const name of readdirSync(`public/pdfjs/${dir}`)) {
        same(`public/pdfjs/${dir}/${name}`, `node_modules/pdfjs-dist/${dir}/${name}`);
      }
    }
  });
});
