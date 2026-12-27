/* The reader and the Journal in use: typing, tapping, leaving and coming back. */
import { createElement, Fragment, type ComponentType, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rollTo } from "../src/lib/day";
import { createEmptyState } from "../src/lib/seed";

/* ---------- Just enough of a page for React: no layout, no styles ---------- */
type Listener = (event: object) => void;
class El {
  nodeType = 1;
  namespaceURI = "http://www.w3.org/1999/xhtml";
  childNodes: El[] = [];
  parentNode: El | null = null;
  attributes: Record<string, string> = {};
  listeners: Record<string, Set<Listener>> = {};
  style = { setProperty() {} };
  dataset = {};
  data = "";
  value = "";
  type = "text";
  clientWidth = 600;
  constructor(readonly nodeName: string) {}
  get tagName() {
    return this.nodeName;
  }
  get ownerDocument() {
    return page;
  }
  get firstChild(): El | null {
    return this.childNodes[0] ?? null;
  }
  get lastChild(): El | null {
    return this.childNodes.at(-1) ?? null;
  }
  get nextSibling(): El | null {
    const all = this.parentNode?.childNodes ?? [];
    return all[all.indexOf(this) + 1] ?? null;
  }
  get textContent(): string {
    return this.nodeType === 3 ? this.data : this.childNodes.map((c) => c.textContent).join("");
  }
  set textContent(text: string) {
    this.childNodes = text ? [textNode(text)] : [];
  }
  set defaultValue(text: string) {
    if (this.nodeName === "TEXTAREA") this.textContent = text;
  }
  set nodeValue(text: string) {
    this.data = text;
  }
  setAttribute(name: string, value: unknown) {
    this.attributes[name.toLowerCase()] = String(value);
  }
  removeAttribute(name: string) {
    delete this.attributes[name.toLowerCase()];
  }
  hasAttribute(name: string) {
    return name.toLowerCase() in this.attributes;
  }
  insertBefore(child: El, before: El | null) {
    child.parentNode?.removeChild(child);
    this.childNodes.splice(before ? this.childNodes.indexOf(before) : this.childNodes.length, 0, child);
    child.parentNode = this;
    return child;
  }
  appendChild(child: El) {
    return this.insertBefore(child, null);
  }
  removeChild(child: El) {
    this.childNodes = this.childNodes.filter((c) => c !== child);
    child.parentNode = null;
    return child;
  }
  addEventListener(type: string, listener: Listener) {
    (this.listeners[type] ??= new Set()).add(listener);
  }
  removeEventListener(type: string, listener: Listener) {
    this.listeners[type]?.delete(listener);
  }
  all(): El[] {
    return this.childNodes.flatMap((c) => (c.nodeType === 1 ? [c, ...c.all()] : []));
  }
  contains(other: El | null): boolean {
    return other === this || this.childNodes.some((c) => c.contains(other));
  }
  querySelector(selector: string) {
    const name = /^\[([\w-]+)\]$/.exec(selector)?.[1];
    return (name && this.all().find((e) => e.hasAttribute(name))) || null;
  }
  querySelectorAll() {
    return [];
  }
  focus() {
    page.activeElement = this;
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 600, height: 800 };
  }
  scrollTo() {}
  scrollIntoView() {}
}
const textNode = (text: string) => Object.assign(new El("#text"), { nodeType: 3, data: text });
const page = Object.assign(new El("#document"), {
  nodeType: 9,
  activeElement: null as El | null,
  oninput: null, // so React listens for typing the usual way
  body: new El("BODY"),
  documentElement: new El("HTML"),
  createElement: (name: string) => new El(name.toUpperCase()),
  createElementNS: (_: string, name: string) => new El(name),
  createTextNode: textNode,
  createComment: textNode,
});
const win = Object.assign(new El("window"), {
  document: page,
  HTMLIFrameElement: class {},
  history: { state: null, pushState() {}, back() {} },
  getSelection: () => null,
  matchMedia: () => ({ matches: true }),
});
Object.assign(page, { defaultView: win });

const planner = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/lib/store", () => ({ usePlanner: () => planner.value }));
vi.mock("react-dom", async (original) => ({
  ...(await original<typeof import("react-dom")>()),
  createPortal: (node: unknown) => node,
}));
// Without the motion: a moving element is a plain one, gone as soon as it leaves
vi.mock("framer-motion", async (original) => ({
  ...(await original<typeof import("framer-motion")>()),
  animate: () => ({ stop() {} }),
  AnimatePresence: ({ children }: { children: ReactNode }) => createElement(Fragment, null, children),
  motion: new Proxy({}, {
    get: (_, tag: string) => {
      const { [tag]: known = ({ children, className, onSubmit, onClick }: Record<string, never>) =>
        createElement(tag, { className, onSubmit, onClick }, children) } = plain;
      return (plain[tag] = known);
    },
  }),
}));
const plain = vi.hoisted(() => ({}) as Record<string, ComponentType<Record<string, never>>>);

const pdf = vi.hoisted(() => ({ open: (() => {}) as () => unknown }));
vi.mock("@/lib/books/pdf", () => ({ openPdf: () => pdf.open() }));
vi.mock("@/lib/books/db", () => ({
  getFile: async () => new Blob(["%PDF-"]),
  getMeta: async () => undefined,
  patchMeta: async () => {},
}));

let root: { render: (node: ReactNode) => void; unmount: () => void };
let box: El;
let act: typeof import("react").act;
beforeEach(async () => {
  const data = new Map<string, string>();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", page);
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
  ({ act } = await import("react"));
  const { createRoot } = await import("react-dom/client");
  box = new El("DIV");
  root = createRoot(box as never);
});
afterEach(() => vi.unstubAllGlobals());

const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 20))));

describe("closing the reader while a PDF is still opening", async () => {
  const { default: Reader } = await import("../src/components/books/Reader");
  const state = createEmptyState("2026-12-27");
  state.books = [{ id: "b", title: "T", author: "A", initials: "T", pages: 3, currentPage: 0, status: "want", spineColor: "", height: 1, fileHash: "h" }];

  it("still asks for the password of a protected one", async () => {
    pdf.open = () => Promise.reject(Object.assign(new Error("This PDF is protected."), { reason: "password" }));
    planner.value = { state, owner: "guest", updateBookPage() {}, finishBook() {}, saveNow() {} };
    await act(async () => root.render(createElement(Reader, { bookId: "b", onClose() {} })));
    await settle();
    expect(box.all().some((e) => e.attributes["aria-label"] === "PDF password")).toBe(true);
    await act(async () => root.unmount());
  });
  for (const early of [true, false]) {
    it(early ? "frees the PDF as soon as it has opened" : "frees one that had opened, once", async () => {
      const destroy = vi.fn(async () => {});
      let opened: (doc: object) => void = () => {};
      pdf.open = () => new Promise((done) => (opened = done));
      planner.value = { state, owner: "guest", updateBookPage() {}, finishBook() {}, saveNow() {} };
      await act(async () => root.render(createElement(Reader, { bookId: "b", onClose() {} })));
      await settle();
      expect(box.textContent).toContain("Opening");
      const doc = { numPages: 3, loadingTask: { destroy }, getPage: () => new Promise(() => {}) };
      if (!early) await act(async () => opened(doc));
      await settle();
      await act(async () => root.unmount());
      if (early) await act(async () => opened(doc));
      await settle();
      expect(destroy).toHaveBeenCalledTimes(1);
    });
  }
});

describe("writing in the Journal", async () => {
  const { JournalView } = await import("../src/components/views/JournalView");
  const named = (label: string) => box.all().find((e) => e.attributes["aria-label"] === label)!;
  const button = (text: string) => box.all().find((e) => e.nodeName === "BUTTON" && e.textContent === text)!;
  /** What the browser would send React for something done to `target`. */
  const send = async (target: El, type: string, more: object = {}) => {
    const event = { type, target, bubbles: true, timeStamp: 1, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...more };
    await act(async () => box.listeners[type]?.forEach((l) => l(event)));
    return event;
  };
  const type = async (label: string, text: string) => {
    named(label).value = text;
    await send(named(label), "input");
  };
  const added = vi.fn();
  const open = async (state = createEmptyState("2026-12-27")) => {
    planner.value = { state, owner: "guest", todayKey: state.currentDate, addJournalEntry: added, saveGratitude: added, plantGardenSeed() {} };
    await act(async () => root.render(createElement(JournalView, { key: "journal" })));
    return state;
  };
  const leave = () => act(async () => root.render(null));

  it("keeps an entry while you look at another page, until it is saved", async () => {
    await open();
    await send(button("Write"), "click");
    await type("Entry title", "Lunch");
    await type("Entry text", "A long story");
    await leave();
    expect(box.textContent).toBe("");
    await open();
    expect([named("Entry title").value, named("Entry text").value]).toEqual(["Lunch", "A long story"]);
    await send(box.all().find((e) => e.nodeName === "FORM" && e.contains(named("Entry title")))!, "submit");
    expect(added).toHaveBeenLastCalledWith("Lunch", "A long story", "Good", []);
    await leave();
    await open();
    expect(named("Entry title")).toBeUndefined();
    await leave();
  });
  it("keeps three good things over midnight and over a visit elsewhere", async () => {
    await open();
    await type("Good thing 1", "Typed at 23:59");
    const next = { ...createEmptyState("2026-12-27"), currentDate: "2026-12-28" };
    await open(next);
    expect(named("Good thing 1").value).toBe("Typed at 23:59");
    await leave();
    await open(next);
    expect(named("Good thing 1").value).toBe("Typed at 23:59");
    expect(box.textContent).toContain("begun 27 Dec, not kept yet");
    await send(button("Clear"), "click");
    expect(named("Good thing 1").value).toBe("");
    await leave();
  });
  it("goes from the title to the text with Enter, and saves nothing yet", async () => {
    added.mockClear();
    await open();
    await send(button("Write"), "click");
    const pressed = await send(named("Entry title"), "keydown", { key: "Enter", isComposing: false });
    expect(pressed.defaultPrevented).toBe(true);
    expect(page.activeElement).toBe(named("Entry text"));
    expect(added).not.toHaveBeenCalled();
    await leave();
  });
  it("opens last year's list from last year's pixels", async () => {
    const kept = { ...createEmptyState("2026-12-27"), gratitude: ["Kept on 27 December", "", ""] };
    await open(rollTo(kept, "2027-06-01"));
    expect(box.textContent).not.toContain("Kept on 27 December");
    expect(named("Next year").attributes.disabled).toBeDefined();
    await send(named("Previous year"), "click");
    expect(box.textContent).toContain("2026 in pixels");
    expect(named("Previous year").attributes.disabled).toBeDefined();
    await send(named("Sunday 27 December"), "click");
    expect(box.textContent).toContain("Kept on 27 December");
    await leave();
  });
  it("opens a saved entry in place, and closes it again", async () => {
    const state = createEmptyState("2026-12-27");
    state.journalEntries = [{ id: "e1", date: "27 Dec", title: "A long day", body: "One.\nTwo.\nThree.", mood: "Good", tags: [] }];
    await open(state);
    const text = () => box.all().find((e) => e.nodeName === "P" && e.textContent === "One.\nTwo.\nThree.")!.attributes.class;
    expect(text()).toContain("line-clamp-2");
    await send(button("A long day"), "click");
    expect(button("A long day").attributes["aria-expanded"]).toBe("true");
    expect(text()).toContain("whitespace-pre-wrap");
    expect(text()).not.toContain("line-clamp");
    await send(button("A long day"), "click");
    expect(text()).toContain("line-clamp-2");
    await leave();
  });
});

describe("a book marked read in its drawer", async () => {
  const { LibraryView } = await import("../src/components/views/LibraryView");

  it("gets its day, once, and only in the planner it was marked in", async () => {
    const updateBook = vi.fn();
    const state = createEmptyState("2027-02-03");
    const book = { id: "b", title: "T", author: "A", initials: "T", pages: 3, currentPage: 0, status: "want" as const, spineColor: "", height: 1 };
    const open = (status: "want" | "read", owner: string, day?: string) => {
      const books = [{ ...book, status, ...(day ? { finishedOn: day } : {}) }];
      planner.value = { state: { ...state, books }, owner, todayKey: state.currentDate, updateBook };
      return act(async () => root.render(createElement(LibraryView, { key: "library" })));
    };
    await open("want", "guest");
    await open("read", "u1");
    expect(updateBook).not.toHaveBeenCalled();
    await open("want", "u1");
    await open("read", "u1");
    expect(updateBook.mock.calls).toEqual([["b", { finishedOn: "2027-02-03" }]]);
    await open("read", "u1", "2027-02-03");
    expect(updateBook).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
  });
});
