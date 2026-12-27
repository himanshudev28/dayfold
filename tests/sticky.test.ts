/* The Sticky list: its rules, loading, backups, and how it travels between devices. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { diffDocs, mergeDocs } from "../src/lib/cloud/merge";
import { fromDocs, isUntouchedDemo, toDocs } from "../src/lib/cloud/shape";
import {
  exportPlanner, importPlanner, PUSH_DELAY, readUserCopy, removeUserData, saveUserCopy, saveUserState, userKey,
} from "../src/lib/cloud/sync";
import { rollTo } from "../src/lib/day";
import { CORRUPT_KEY, loadState, saveState, STORAGE_KEY, V2_KEY } from "../src/lib/persist";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import {
  addSticky, changeSticky, editedSticky, keepSticky, MAX_REMOVED_STICKY, MAX_STICKY, MAX_STICKY_TEXT, removeSticky, restoreSticky,
  stickyFull,
} from "../src/lib/sticky";
import type { PlannerState, StickyItem } from "../src/lib/types";
import { createCloud, memory, type Client } from "./helpers/cloud";

const DAY = "2027-03-10";
const item = (id: string, over: Partial<StickyItem> = {}): StickyItem => ({ id, text: id, kind: "note", done: false, ...over });
const empty = (...sticky: StickyItem[]): PlannerState => ({ ...createEmptyState(DAY), sticky });
const add = (id: string, over: Partial<StickyItem> = {}) => (s: PlannerState) => addSticky(s, item(id, over));
const change = (id: string, c: Parameters<typeof changeSticky>[2]) => (s: PlannerState) => changeSticky(s, id, c);
const remove = (id: string) => (s: PlannerState) => removeSticky(s, id)!.state;
const ids = (s: PlannerState) => (s.sticky ?? []).map((x) => x.id);
/** What a Dayfold from before Sticky saved. */
const before = (s: PlannerState): PlannerState => {
  const old = structuredClone(s);
  delete old.sticky;
  delete old.removedStickyIds;
  return old;
};

describe("adding and changing", () => {
  it("puts the newest on top, as a note or a to-do that is not done", () => {
    const s = add("b", { kind: "todo", text: "  two \n lines " })(add("a")(empty()));
    expect(s.sticky).toEqual([item("b", { kind: "todo", text: "two lines" }), item("a")]);
  });

  it("starts a list on a planner from before Sticky", () => {
    expect(ids(add("a")(before(empty())))).toEqual(["a"]);
  });

  it("ignores empty text, and keeps the old text when an edit leaves none", () => {
    const s = empty(item("a"));
    expect(add("b", { text: "   " })(s)).toBe(s);
    expect(change("a", { text: "  " })(s).sticky).toEqual([item("a")]);
    expect(change("gone", { text: "x" })(s)).toBe(s);
  });

  it("changes only the one item: its text, its kind, its tick", () => {
    let s = empty(item("a"), item("b"));
    s = change("a", { text: "new" })(s);
    s = change("a", { kind: "todo" })(s);
    s = change("a", { done: true })(s);
    expect(s.sticky).toEqual([item("a", { text: "new", kind: "todo", done: true }), item("b")]);
    // A plain note has no tick, so turning back into a to-do starts open
    expect(change("a", { kind: "todo" })(change("a", { kind: "note" })(s)).sticky![0].done).toBe(false);
  });
});

describe("an open edit", () => {
  const opened = item("a", { text: "milk" });
  const save = (now: Pick<StickyItem, "text" | "kind">, meanwhile: PlannerState) => {
    const edit = editedSticky(opened, now);
    return (edit ? changeSticky(meanwhile, "a", edit) : meanwhile).sticky![0];
  };

  it("saves only what was changed in it, so a newer edit from another device stays", () => {
    const meanwhile = empty(item("a", { text: "milk and eggs", kind: "todo", done: true }));
    // Opened and left as it was, or emptied
    expect(save({ text: "milk", kind: "note" }, meanwhile)).toEqual(meanwhile.sticky![0]);
    expect(save({ text: " ", kind: "note" }, meanwhile)).toEqual(meanwhile.sticky![0]);
    expect(save({ text: "bread", kind: "note" }, meanwhile)).toMatchObject({ text: "bread", kind: "todo", done: true });
    expect(save({ text: "milk", kind: "todo" }, empty(item("a", { text: "milk and eggs" })))).toMatchObject({ text: "milk and eggs", kind: "todo" });
  });
});

describe("limits", () => {
  const filled = () => empty(...Array.from({ length: MAX_STICKY }, (_, i) => item(`i${i}`)));

  it("takes no more than the most, and says when it is full", () => {
    const s = filled();
    expect(stickyFull(s)).toBe(true);
    expect(add("more")(s)).toBe(s);
    expect(ids(add("more")(remove("i0")(s)))).toContain("more");
  });

  it("cuts a text that is too long, never through an emoji", () => {
    const long = (text: string) => add("a", { text })(empty()).sticky![0].text;
    expect(long("x".repeat(MAX_STICKY_TEXT + 50))).toHaveLength(MAX_STICKY_TEXT);
    const cut = long("x".repeat(MAX_STICKY_TEXT - 1) + "\u{1F511}\u{1F511}");
    expect(cut).toBe("x".repeat(MAX_STICKY_TEXT - 1));
    expect(change("a", { text: "y".repeat(500) })(empty(item("a"))).sticky![0].text).toHaveLength(MAX_STICKY_TEXT);
  });

  it("Undo gives an item back even if the list has filled up meanwhile", () => {
    const { state, removed } = removeSticky(filled(), "i3")!;
    expect(restoreSticky(add("more")(state), removed, "back").sticky).toHaveLength(MAX_STICKY + 1);
  });

  it("never drops items that are over the limit, as after joining two devices", () => {
    const many = empty(...Array.from({ length: MAX_STICKY + 9 }, (_, i) => item(`i${i}`)));
    const store = memory();
    saveState(store, many);
    expect(loadState(store, DAY).state.sticky).toHaveLength(MAX_STICKY + 9);
    expect(fromDocs(toDocs(many), empty()).sticky).toEqual(many.sticky);
  });
});

describe("removing and Undo", () => {
  it("remembers what was removed, and Undo puts it back where it was, as a new item", () => {
    const s = empty(item("a"), item("b", { kind: "todo", done: true }), item("c"));
    const { state, removed } = removeSticky(s, "b")!;
    expect(ids(state)).toEqual(["a", "c"]);
    expect(state.removedStickyIds).toEqual(["b"]);
    const back = restoreSticky(state, removed, "b2");
    expect(back.sticky).toEqual([item("a"), item("b2", { text: "b", kind: "todo", done: true }), item("c")]);
    expect(back.removedStickyIds).toEqual(["b"]);
    expect(restoreSticky(back, removed, "b2")).toBe(back); // pressed twice
    const again = remove("b2")(back);
    expect(restoreSticky(again, removed, "b2")).toBe(again);
    expect(removeSticky(state, "b")).toBeNull();
  });

  it("remembers a bounded number of removed items, the newest", () => {
    const s = { ...empty(item("a")), removedStickyIds: Array.from({ length: MAX_REMOVED_STICKY }, (_, i) => `old${i}`) };
    const next = remove("a")(s).removedStickyIds!;
    expect(next).toHaveLength(MAX_REMOVED_STICKY);
    expect(next.at(-1)).toBe("a");
  });
});

describe("days", () => {
  it("nothing in it belongs to a day: midnight, a month and a wrong clock change nothing", () => {
    const s = remove("x")(empty(item("a", { kind: "todo", done: true }), item("b"), item("x")));
    for (const to of ["2027-03-11", "2027-04-20", "2028-01-01", "2027-03-01"]) {
      const next = rollTo(s, to);
      expect(next.sticky).toBe(s.sticky);
      expect(next.removedStickyIds).toBe(s.removedStickyIds);
      expect(diffDocs(toDocs(s), toDocs(next))).toEqual([]);
      expect(JSON.stringify(next.days)).not.toContain("sticky");
    }
  });
});

describe("loading", () => {
  const load = (state: unknown, key = STORAGE_KEY) => {
    const store = memory();
    store.setItem(key, typeof state === "string" ? state : JSON.stringify(state));
    return { ...loadState(store, DAY), store };
  };

  it("gives back what was saved", () => {
    const s = remove("x")(empty(item("a", { kind: "todo", done: true }), item("b"), item("x")));
    expect(load(s)).toMatchObject({ problem: null, canSave: true, state: s });
  });

  it("loads data from before Sticky without calling it damaged or adding the examples", () => {
    const old = before({ ...createInitialState(DAY), steps: 4321 });
    const { state, problem } = load(old);
    expect(problem).toBeNull();
    expect(state).toEqual(old);
    expect(ids(state)).toEqual([]);
    // The oldest saved format too
    expect(ids(load({ xp: 71, tasks: [] }, V2_KEY).state)).toEqual([]);
  });

  it("keeps the good items of a damaged list, and a copy of the original", () => {
    const raw = JSON.stringify({
      ...empty(),
      sticky: [null, 4, { text: "no id" }, { id: "a", text: "fine", kind: "todo", done: true }, { id: "b", text: 5, kind: "poster" }],
      removedStickyIds: ["x", 3],
    });
    const { state, problem, store } = load(raw);
    expect(problem).toBe("repaired");
    expect(state.sticky).toEqual([item("a", { text: "fine", kind: "todo", done: true }), item("b", { text: "" })]);
    expect(state.removedStickyIds).toEqual(["x"]);
    expect(store.getItem(CORRUPT_KEY)).toBe(raw);
    expect(load({ ...empty(), sticky: "gone" }).state.sticky).toEqual([]);
  });
});

describe("a tab that is still on the older Dayfold", () => {
  it("saves without the list, and the list here stays", () => {
    const here = remove("x")(empty(item("a"), item("x")));
    const theirs = { ...before(here), steps: 9 };
    expect(keepSticky(theirs, here)).toEqual({ ...here, steps: 9 });
    // A tab that knows the list is believed, also when it has emptied it
    const emptied = remove("a")(here);
    expect(keepSticky(emptied, here)).toBe(emptied);
    expect(keepSticky(theirs, theirs)).toBe(theirs);
  });

  /** Saves what is stored under `key` as that version does, with `steps` changed. */
  const olderSaves = (store: ReturnType<typeof memory>, key: string, steps = 9, base = {}) => {
    const found = JSON.parse(store.getItem(key)!);
    const state = { ...before(found.state ?? found), steps };
    const record = found.state ? { ...found, state, base: { ...found.base, ...base } } : state;
    store.setItem(key, JSON.stringify(record));
  };

  it("cannot wipe a guest's list, even when it is the only tab left", () => {
    const store = memory();
    const here = remove("x")(empty(item("a", { kind: "todo", done: true }), item("x")));
    saveState(store, here);
    olderSaves(store, STORAGE_KEY);
    olderSaves(store, STORAGE_KEY, 10);
    const { state, problem } = loadState(store, DAY);
    expect(problem).toBeNull();
    expect(state).toMatchObject({ steps: 10, sticky: here.sticky, removedStickyIds: ["x"] });
  });

  it("brings back the list as it was last saved: not one from before a reset or a restored backup", () => {
    const store = memory();
    saveState(store, empty(item("private")));
    for (const next of [createInitialState(DAY), createEmptyState(DAY), empty(item("restored"))]) {
      saveState(store, next); // Start fresh, reset, its Undo and a backup all save like this
      olderSaves(store, STORAGE_KEY);
      expect(loadState(store, DAY).state.sticky).toEqual(next.sticky);
    }
  });

  it("a full disk stops only the copy of the list, and leaves no outdated one", () => {
    const store = memory();
    saveState(store, empty(item("private")));
    store.full = (key) => key.endsWith(":sticky");
    expect(saveState(store, { ...empty(item("b")), steps: 7 })).toBe(true);
    expect(loadState(store, DAY).state).toMatchObject({ steps: 7, sticky: [item("b")] });
    olderSaves(store, STORAGE_KEY);
    expect(loadState(store, DAY).state.sticky).toBeUndefined();
  });

  it("a damaged copy of the list is passed over", () => {
    const store = memory();
    saveState(store, empty(item("a")));
    olderSaves(store, STORAGE_KEY);
    for (const [raw, left] of [["{", undefined], ["[]", undefined], ['{"sticky":7}', []], ['{"sticky":[{"id":"b","text":"b","kind":"note","done":false},4]}', ["b"]]] as const) {
      store.setItem(`${STORAGE_KEY}:sticky`, raw);
      const { state, canSave } = loadState(store, DAY);
      expect([state.sticky?.map((x) => x.id), canSave, state.steps]).toEqual([left, true, 9]);
    }
  });

  it("does not undo what was changed here and not sent yet, nor what it has heard from another device", () => {
    const store = memory();
    const agreed = empty(item("a"), item("b"), item("c"));
    const base = (s: PlannerState) => ({ "data/sticky": toDocs(s)["data/sticky"] });
    saveUserCopy(store, "u", agreed, toDocs(agreed), null);
    const here = change("a", { text: "changed here" })(add("unsent")(remove("b")(agreed)));
    saveUserState(store, "u", here);
    const elsewhere = change("c", { text: "changed elsewhere" })(add("theirs")(agreed));
    olderSaves(store, userKey("u"), 9, base(elsewhere));
    // Heard by the open tab, and the same when that has been closed
    for (let i = 0; i < 2; i += 1) {
      const next = readUserCopy(store, "u", DAY)!;
      expect(next.steps).toBe(9);
      expect(ids(next).sort()).toEqual(["a", "c", "theirs", "unsent"]);
      expect(next.sticky).toContainEqual(item("a", { text: "changed here" }));
      expect(next.sticky).toContainEqual(item("c", { text: "changed elsewhere" }));
      expect(next.removedStickyIds).toEqual(["b"]);
    }
  });

  it("while the older rules are live, nothing is online yet and the list stays all the same", () => {
    const store = memory();
    saveUserCopy(store, "u", empty(), {}, null);
    saveUserState(store, "u", empty(item("mine")));
    olderSaves(store, userKey("u"));
    expect(ids(readUserCopy(store, "u", DAY)!)).toEqual(["mine"]);
  });

  it("the list goes with its account: signing out removes it, and nobody else ever gets it", () => {
    const store = memory();
    saveState(store, empty(item("guest")));
    saveUserCopy(store, "ann", empty(item("ann's")), {}, null);
    saveUserCopy(store, "bob", empty(item("bob's")), {}, null);
    removeUserData(store, "ann");
    expect([...store.data.entries()].filter(([, value]) => value.includes("ann's"))).toEqual([]);
    expect(saveUserState(store, "ann", empty(item("late")))).toBe(false); // from a tab that was still open
    expect([...store.data.keys()].filter((key) => key.includes(":ann"))).toEqual([]);
    for (const key of [STORAGE_KEY, userKey("bob")]) olderSaves(store, key);
    expect(ids(loadState(store, DAY).state)).toEqual(["guest"]);
    expect(ids(readUserCopy(store, "bob", DAY)!)).toEqual(["bob's"]);
    saveUserCopy(store, "ann", createEmptyState(DAY), {}, null);
    olderSaves(store, userKey("ann"));
    expect(ids(readUserCopy(store, "ann", DAY)!)).toEqual([]);
  });
});

describe("the demo", () => {
  it("has one or two examples; a new account has none", () => {
    const demo = createInitialState(DAY).sticky!;
    expect(demo.length).toBeGreaterThan(0);
    expect(demo.length).toBeLessThanOrEqual(2);
    expect(JSON.stringify(demo)).not.toMatch(/Himanshu|\$/);
    expect(createEmptyState(DAY).sticky).toEqual([]);
    expect(toDocs(createEmptyState(DAY))).not.toHaveProperty("data/sticky");
  });

  it("is untouched until somebody uses the list", () => {
    const demo = createInitialState(DAY);
    const [first, second] = ids(demo);
    for (const s of [demo, rollTo(demo, "2027-03-15"), JSON.parse(JSON.stringify(demo))]) {
      expect(isUntouchedDemo(s)).toBe(true);
    }
    for (const edit of [add("x"), change(second, { done: true }), change(first, { text: "x" }), remove(first)]) {
      expect(isUntouchedDemo(edit(demo))).toBe(false);
    }
    expect(isUntouchedDemo(remove(first)(remove(second)(demo)))).toBe(false);
  });

  it("saved before Sticky is untouched too, and only until it is used", () => {
    const old = before(createInitialState(DAY));
    expect(isUntouchedDemo(old)).toBe(true);
    expect(isUntouchedDemo(rollTo(old, "2027-04-02"))).toBe(true);
    expect(isUntouchedDemo({ ...old, steps: 1 })).toBe(false);
    const used = add("x")(old);
    expect(isUntouchedDemo(used)).toBe(false);
    expect(isUntouchedDemo(remove("x")(used))).toBe(false);
  });
});

describe("backups", () => {
  const restore = (backup: PlannerState, current: PlannerState) => {
    vi.setSystemTime(new Date(2027, 2, 10, 9));
    const result = importPlanner(exportPlanner(backup), memory(), current, "u");
    if (!result.ok) throw new Error(result.error);
    return result.state;
  };
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("give the list back", () => {
    const s = remove("x")(empty(item("a", { kind: "todo", done: true }), item("x")));
    expect(restore(s, empty())).toMatchObject({ sticky: s.sticky, removedStickyIds: ["x"] });
  });

  it("from before Sticky leave the list as it is", () => {
    const now = remove("x")(empty(item("a"), item("x")));
    const old = { ...before(empty()), steps: 77 };
    expect(restore(old, now)).toMatchObject({ steps: 77, sticky: now.sticky, removedStickyIds: ["x"] });
    expect(restore(old, before(empty())).sticky).toBeUndefined();
  });

  it("replace the list: what they do not have counts as removed, what they bring back is new", () => {
    const now = remove("back")(empty(item("later"), item("both"), item("back")));
    const next = restore(empty(item("both"), item("back")), now);
    expect(next.sticky!.map((x) => x.text)).toEqual(["both", "back"]);
    expect(ids(next)[0]).toBe("both");
    expect(next.removedStickyIds).toEqual(["back", "later"]);
    expect(next.removedStickyIds).not.toContain(ids(next)[1]);
  });
});

describe("as a document", () => {
  const s = () => remove("x")(empty(item("b", { kind: "todo", done: true }), item("a"), item("x")));

  it("comes back the same on a new device, in the same order", () => {
    const other = fromDocs(toDocs(s()), createEmptyState(DAY));
    expect(other.sticky).toEqual(s().sticky);
    expect(other.removedStickyIds).toEqual(["x"]);
    expect(diffDocs(toDocs(s()), toDocs(other))).toEqual([]);
  });

  it("is a document of its own: no other one changes with it", () => {
    const start = createInitialState(DAY);
    const [first] = ids(start);
    for (const edit of [add("n"), change(first, { text: "n" }), remove(first)]) {
      expect(diffDocs(toDocs(start), toDocs(edit(start))).map((d) => d.doc)).toEqual(["data/sticky"]);
    }
  });

  it("is not there for somebody who never used it, nor for a planner from before Sticky", () => {
    expect(toDocs(empty())).not.toHaveProperty("data/sticky");
    const old = before(createInitialState(DAY));
    expect(toDocs(old)).not.toHaveProperty("data/sticky");
    expect(fromDocs(toDocs(old), old).sticky).toBeUndefined();
  });

  it("a removed item is not shown even if its document still has it", () => {
    const docs = toDocs(remove("a")(empty(item("a"), item("b"))));
    // As an older Dayfold may have left it: remembered as removed, and still in the list
    const both = toDocs(change("a", { text: "edited" })(empty(item("a"), item("b"))));
    docs["data/sticky"] = { ...docs["data/sticky"], sticky: both["data/sticky"].sticky };
    expect(JSON.stringify(docs["data/sticky"].sticky)).toContain("edited");
    expect(ids(fromDocs(docs, empty()))).toEqual(["b"]);
  });
});

/* From here on: the real sync engine on two devices */
describe("two devices", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const advance = () => vi.advanceTimersByTimeAsync(PUSH_DELAY + 10);
  async function two(...sticky: StickyItem[]) {
    const cloud = createCloud({ sticky }, DAY);
    const { server } = cloud;
    // As firestore.rules has it: what leaves the list is remembered
    const { apply } = server;
    const on = (field: string) => Object.keys((server.docs["data/sticky"]?.[field] as { items: object } | undefined)?.items ?? {});
    server.apply = (...write) => {
      const was = on("sticky");
      apply(...write);
      expect([...on("sticky"), ...on("removed")]).toEqual(expect.arrayContaining(was));
      expect(on("removed").length).toBeLessThanOrEqual(400);
    };
    const a = cloud.device(advance);
    const b = cloud.device(advance);
    await a.pull();
    await b.pull();
    return { ...cloud, a, b };
  }
  async function settle(...devices: Client[]) {
    for (let i = 0; i < 3; i += 1) for (const d of devices) await d.sync();
  }
  const same = (server: { docs: Parameters<typeof diffDocs>[0] }, ...devices: Client[]) => {
    for (const d of devices) {
      expect(diffDocs(server.docs, toDocs(d.state))).toEqual([]);
      expect(d.report).toMatchObject({ syncStatus: "saved", pendingCount: 0 });
    }
  };

  it("an item added, ticked and edited on one shows on the other", async () => {
    const { server, a, b } = await two();
    a.edit(add("n", { kind: "todo" }));
    await settle(a, b);
    b.edit(change("n", { done: true }));
    await settle(b, a);
    a.edit(change("n", { text: "new words" }));
    await settle(a, b);
    for (const d of [a, b]) expect(d.state.sticky).toEqual([item("n", { kind: "todo", done: true, text: "new words" })]);
    same(server, a, b);
  });

  it("changes made offline on both are all kept", async () => {
    const { server, a, b } = await two(item("one", { kind: "todo" }), item("two"));
    a.connect(false);
    b.connect(false);
    a.edit(add("fromA"));
    a.edit(change("one", { done: true }));
    b.edit(add("fromB"));
    b.edit(change("one", { text: "renamed" }));
    b.edit(change("two", { text: "two!" }));
    a.connect(true);
    await settle(a);
    b.connect(true);
    await settle(b, a);
    for (const d of [a, b]) {
      expect(new Set(ids(d.state))).toEqual(new Set(["fromA", "fromB", "one", "two"]));
      expect(d.state.sticky!.find((x) => x.id === "one")).toEqual(item("one", { kind: "todo", done: true, text: "renamed" }));
      expect(d.state.sticky!.find((x) => x.id === "two")!.text).toBe("two!");
    }
    expect(ids(a.state)).toEqual(ids(b.state));
    same(server, a, b);
  });

  for (const first of ["the one that removed it", "the one that edited it"]) {
    it(`a removed item does not come back when it was edited offline elsewhere (${first} syncs first)`, async () => {
      const { server, a, b } = await two(item("gone"), item("stays"));
      a.connect(false);
      b.connect(false);
      a.edit(remove("gone"));
      b.edit(change("gone", { text: "edited meanwhile" }));
      const [one, other] = first === "the one that removed it" ? [a, b] : [b, a];
      one.connect(true);
      await settle(one);
      other.connect(true);
      await settle(other, one);
      for (const d of [a, b]) expect(ids(d.state)).toEqual(["stays"]);
      expect(JSON.stringify(server.docs["data/sticky"].sticky)).not.toContain("edited meanwhile");
      same(server, a, b);
    });
  }

  it("Undo after the removal has reached the other device brings the item back on both", async () => {
    const { server, a, b } = await two(item("x"), item("y"));
    const { state, removed } = removeSticky(a.state, "x")!;
    a.edit(() => state);
    await settle(a, b);
    expect(ids(b.state)).toEqual(["y"]);
    a.edit((s) => restoreSticky(s, removed, "x2"));
    await settle(a, b);
    for (const d of [a, b]) expect(d.state.sticky).toEqual([item("x2", { text: "x" }), item("y")]);
    same(server, a, b);
  });

  it("Undo while the removal is on its way, its answer lost, brings the item back on both", async () => {
    const { server, a, b } = await two(item("x"), item("y"));
    const { state, removed } = removeSticky(a.state, "x")!;
    a.edit(() => state);
    await a.push();
    a.serverGets();
    a.edit((s) => restoreSticky(s, removed, "x2"));
    await a.ack();
    b.edit(change("y", { text: "y2" }));
    await settle(a, b, a, b);
    for (const d of [a, b]) expect(d.state.sticky).toEqual([item("x2", { text: "x" }), item("y", { text: "y2" })]);
    same(server, a, b);
  });

  it("never sends a list the rules refuse, also after more removals than are remembered", async () => {
    const { server, a, b } = await two(item("x"), item("y"));
    const sent: string[] = [];
    server.reject = (names) => {
      sent.push(...names);
      return null;
    };
    a.connect(false);
    a.edit(remove("x"));
    for (let i = 0; i < MAX_REMOVED_STICKY + 5; i += 1) {
      a.edit(add(`n${i}`));
      a.edit(remove(`n${i}`));
    }
    b.edit(remove("y"));
    await b.sync();
    expect(a.state.removedStickyIds).not.toContain("x");
    a.connect(true);
    await settle(a, b);
    const left = server.docs["data/sticky"] as unknown as Record<"sticky" | "removed", { items: object }>;
    expect(left.sticky.items).toEqual({});
    for (const d of [a, b]) expect(ids(d.state)).toEqual([]);
    // Settled, not sending for ever
    const after = sent.length;
    await settle(a, b);
    expect(sent).toHaveLength(after);
    same(server, a, b);
  });

  it("an offline Undo does not bring back what another device deleted meanwhile", async () => {
    const { server, a, b } = await two(item("x"), item("y"));
    a.connect(false);
    const { state, removed } = removeSticky(a.state, "x")!;
    a.edit(() => state);
    a.edit((s) => restoreSticky(s, removed, "x2"));
    b.edit(remove("y"));
    await b.sync();
    a.connect(true);
    await settle(a, b);
    for (const d of [a, b]) {
      expect(d.state.sticky).toEqual([item("x2", { text: "x" })]);
      expect([...d.state.removedStickyIds!].sort()).toEqual(["x", "y"]);
    }
    same(server, a, b);
  });

  it("a day passing on one of them changes nothing", async () => {
    const { server, a, b } = await two(item("x"));
    a.roll("2027-03-11");
    a.edit(add("next day"));
    await settle(a, b);
    for (const d of [a, b]) expect(ids(d.state)).toEqual(["next day", "x"]);
    b.roll("2027-03-11");
    await settle(b, a);
    same(server, a, b);
  });

  describe("while the server still has the rules from before Sticky", () => {
    const refuse = (names: string[]) => (names.includes("data/sticky") ? { code: "permission-denied" } : null);
    const tries = (server: { attempts: string[][] }) => server.attempts.filter((n) => n.includes("data/sticky")).length;

    it("everything else is saved as before, at once and later", async () => {
      const { server, a, b } = await two();
      server.reject = refuse;
      a.edit(add("mine"));
      a.edit((s) => ({ ...s, dailyBudget: 7, waterGlasses: 4 }));
      await a.push();
      await a.ack();
      await b.pull();
      expect([b.state.dailyBudget, b.state.waterGlasses]).toEqual([7, 4]);
      // Alone in its transaction, tried once, then left alone
      expect(server.attempts.filter((n) => n.includes("data/sticky"))).toEqual([["data/sticky"]]);
      for (let i = 0; i < 30; i += 1) {
        await vi.advanceTimersByTimeAsync(60_000);
        await a.pull();
        await a.ack();
      }
      expect(tries(server)).toBe(1);
      // Later edits, here and there, still travel both ways
      a.edit((s) => ({ ...s, steps: 100 }));
      await a.push();
      await a.ack();
      b.edit((s) => ({ ...s, waterGlasses: 6 }));
      await b.sync();
      await a.pull();
      await b.pull();
      expect([a.state.waterGlasses, b.state.steps]).toEqual([6, 100]);
      expect(tries(server)).toBe(1);
      expect(a.report).toMatchObject({ syncStatus: "error" });
      expect(a.report?.syncMessage).toBe("Could not save sticky online. It is kept on this device.");
      expect(b.report).toMatchObject({ syncStatus: "saved", pendingCount: 0 }); // never used it: hears nothing of this
    });

    it("the items stay on the device, and go up once the rules are published", async () => {
      const { server, a, b } = await two();
      server.reject = refuse;
      a.edit(add("one"));
      a.edit(add("two", { kind: "todo" }));
      await settle(a, b);
      // Signing out says that something is only here
      const leaving = a.engine.flush();
      await vi.advanceTimersByTimeAsync(9000);
      expect(await leaving).toMatchObject({ ok: false });
      // Closed and opened again, still refused
      a.engine.stop();
      a.boot();
      await settle(a);
      expect(ids(a.state)).toEqual(["two", "one"]);
      expect(ids(b.state)).toEqual([]);
      expect(server.docs["data/sticky"]?.sticky ?? { items: {} }).toMatchObject({ items: {} });

      server.reject = null; // published
      a.engine.stop();
      a.boot();
      await settle(a, b);
      for (const d of [a, b]) expect(ids(d.state)).toEqual(["two", "one"]);
      same(server, a, b);
    });

    it("without reopening, the next change to the list sends all of it", async () => {
      const { server, a, b } = await two();
      server.reject = refuse;
      a.edit(add("one"));
      await settle(a);
      server.reject = null;
      a.edit(add("two"));
      await settle(a, b);
      for (const d of [a, b]) expect(ids(d.state)).toEqual(["two", "one"]);
      same(server, a, b);
    });
  });

  it("a device that was still on the older Dayfold takes the list over instead of emptying it", async () => {
    const { server, a, b } = await two();
    a.edit(add("one"));
    a.edit(add("two"));
    a.edit(remove("one"));
    await settle(a, b);
    // The older app on B heard of the list, but saved its planner without it
    b.engine.stop();
    const key = userKey("u");
    const copy = JSON.parse(b.store.getItem(key)!);
    expect(copy.base["data/sticky"]).toBeDefined();
    copy.state = before(copy.state);
    b.store.setItem(key, JSON.stringify(copy));
    expect(ids(readUserCopy(b.store, "u", DAY)!)).toEqual(["two"]);
    const writes = server.written.length;
    b.boot();
    await settle(b, a);
    expect(server.written).toHaveLength(writes);
    for (const d of [a, b]) expect([ids(d.state), d.state.removedStickyIds]).toEqual([["two"], ["one"]]);
    same(server, a, b);
  });
});
