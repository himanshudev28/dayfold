/* Two windows of one browser at a first sign-in, and what a page that had to go leaves for the next. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  differenceOf, firstCopy, firstPlanner, metaOf, openAccount, readUserCopy, recordOf, saveUserCopy, saveUserState,
  userKey, withDifference, type Turn,
} from "../src/lib/cloud/sync";
import { readUserPlanner } from "../src/lib/cloud/copy";
import { toDocs } from "../src/lib/cloud/shape";
import { createUsage } from "../src/lib/cloud/usage";
import { markOf } from "../src/lib/lead";
import { addGlasses } from "../src/lib/day";
import { loadState, STORAGE_KEY } from "../src/lib/persist";
import { createEmptyState, createInitialState } from "../src/lib/seed";
import { addTask, memory } from "./helpers/cloud";

const DAY = "2027-03-10";
const usage = () => createUsage(memory(), "usage", () => DAY);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2027, 2, 10, 9));
  return () => vi.useRealTimers();
});

describe("a first sign-in in two windows", () => {
  const guest = { ...createInitialState(DAY), waterGlasses: 5, waterLastTime: "08:30", xp: 77 };

  it("the second to choose opens what the first one started, and writes nothing", async () => {
    const store = memory();
    const first = firstCopy(store, "u", firstPlanner("bring", guest), {}, null)!;
    expect(first.there).toBe(false);
    const before = store.getItem(userKey("u"));
    const second = firstCopy(store, "u", firstPlanner("fresh", guest), {}, null)!;
    expect(second.there).toBe(true);
    expect(second.state.xp).toBe(77);
    expect(store.getItem(userKey("u"))).toBe(before);
  });

  it("a copy that appeared while the server was asked is opened, whatever the server said", async () => {
    for (const docs of [{}, toDocs(addTask("theirs")(createEmptyState(DAY)))]) {
      const store = memory();
      // The other window chose, and was edited, while this one waited
      const fetchAll = async () => {
        saveUserCopy(store, "u", addTask("mine")(createEmptyState(DAY)), {}, null);
        return { docs, newest: { days: null, data: null } };
      };
      const found = await openAccount({ fetchAll } as never, store, "u", guest, usage());
      expect(found).toMatchObject({ kind: "cloud", there: true });
      expect(readUserCopy(store, "u", DAY)!.tasks.map((t) => t.id)).toEqual(["mine"]);
    }
  });

  it("looks for that copy only when its turn has come", async () => {
    const store = memory();
    const turn: Turn = async (work) => {
      saveUserCopy(store, "u", addTask("mine")(createEmptyState(DAY)), {}, null);
      return work();
    };
    const remote = { fetchAll: async () => ({ docs: {}, newest: { days: null, data: null } }) };
    expect(await openAccount(remote as never, store, "u", guest, usage(), turn)).toMatchObject({ there: true });
  });

  it("the glasses drunk today stay with the guest planner", () => {
    const brought = firstPlanner("bring", guest);
    expect([brought.waterGlasses, brought.waterLastTime]).toEqual([0, ""]);
    expect({ ...brought, waterGlasses: 5, waterLastTime: "08:30" }).toEqual(guest);
    expect(guest.waterGlasses).toBe(5);
  });
});

describe("what a page leaves behind", () => {
  it("carries edits onto a planner that has gone on meanwhile, adding up what adds up", () => {
    const was = addTask("a")(createEmptyState(DAY));
    const left = differenceOf(was, addTask("b")(addGlasses({ ...was, steps: was.steps + 10, theme: "dark" }, 2, "09:00")));
    const now = withDifference(addTask("c")(addGlasses({ ...was, steps: was.steps + 5 }, 1, "10:00")), left);
    expect(now).toMatchObject({ steps: was.steps + 15, waterGlasses: 3, theme: "dark" });
    expect(now.tasks.map((t) => t.id).sort()).toEqual(["a", "b", "c"]);
  });

  it("changes nothing when there is no difference", () => {
    const was = addTask("a")(createEmptyState(DAY));
    expect(withDifference(was, differenceOf(was, was))).toEqual(was);
  });
});

describe("the record with a mark", () => {
  const mark = ["w1", { w1: 3, w2: 1 }, 42] as [string, Record<string, number>, number];

  it("reads back as the same planner, and by a Dayfold that knows no marks", () => {
    const store = memory();
    const state = addTask("a")(createEmptyState(DAY));
    saveUserCopy(store, "u", state, {}, null);
    saveUserState(store, "u", state, mark);
    const raw = store.getItem(userKey("u"))!;
    expect(markOf(raw)).toEqual(mark);
    expect(raw).toBe(recordOf(store, userKey("u"), state, mark));
    expect(readUserPlanner(raw, DAY)).toEqual(state);
    expect(readUserCopy(store, "u", DAY)).toEqual(state);
    expect(metaOf(store, "u").base).toEqual({});

    const demo = createInitialState(DAY);
    store.setItem(STORAGE_KEY, recordOf(store, STORAGE_KEY, demo, mark));
    expect(loadState(store, DAY)).toMatchObject({ problem: null, state: demo });
    expect(loadState(store, DAY).state).not.toHaveProperty("mark"); // or it would be written back, out of date
  });
});
