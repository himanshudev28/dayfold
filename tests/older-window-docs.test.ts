import { describe, expect, it } from "vitest";
import { readUserCopy, saveUserCopy, userKey } from "../src/lib/cloud/copy";
import { toDocs } from "../src/lib/cloud/shape";
import { prefsOf, extrasOf, setPref, setExtra, addPagesRead } from "../src/lib/planner-docs";
import { createEmptyState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";

const DAY = "2027-01-02";
const memory = () => {
  const kept: Record<string, string> = {};
  return {
    kept,
    getItem: (k: string) => kept[k] ?? null,
    setItem: (k: string, v: string) => void (kept[k] = v),
    removeItem: (k: string) => void delete kept[k],
  };
};
/** The stored copy as a Dayfold from before these documents writes it: it knows neither, in the planner or in what it agreed. */
const olderSave = (store: ReturnType<typeof memory>, state: PlannerState, base: ReturnType<typeof toDocs>) => {
  const plain = { ...state };
  delete plain.prefs;
  delete plain.extras;
  store.kept[userKey("u")] = JSON.stringify({ state: plain, base, cursor: { days: null, data: null }, inFlight: {}, device: "old" });
};

describe("a window from before the choices and the extras saves", () => {
  const agreed = setExtra(setPref(createEmptyState(DAY), "accent", "teal"), "gymName", "Push day");

  it("a choice made here and not sent yet stays", () => {
    const store = memory();
    saveUserCopy(store, "u", agreed, toDocs(agreed), null);
    const here = addPagesRead(setPref(agreed, "accent", "rose"), DAY, 12);
    // The older window agreed the same as this one, and leaves both documents out
    olderSave(store, agreed, toDocs(agreed));
    const back = readUserCopy(store, "u", DAY, store.kept[userKey("u")], here)!;
    expect(prefsOf(back).accent).toBe("rose");
    expect(extrasOf(back).pagesRead[DAY]).toBe(12);
    expect(extrasOf(back).gymName).toBe("Push day");
  });

  it("what another device changed meanwhile comes in beside it", () => {
    const store = memory();
    saveUserCopy(store, "u", agreed, toDocs(agreed), null);
    const here = setPref(agreed, "accent", "rose");
    // The older window has heard the phone rename the workout
    olderSave(store, agreed, toDocs(setExtra(agreed, "gymName", "Leg day")));
    const back = readUserCopy(store, "u", DAY, store.kept[userKey("u")], here)!;
    expect(prefsOf(back).accent).toBe("rose");
    expect(extrasOf(back).gymName).toBe("Leg day");
  });

  it("an older window that kept nothing of them in what it agreed takes nothing away", () => {
    const store = memory();
    saveUserCopy(store, "u", agreed, toDocs(agreed), null);
    const here = setPref(agreed, "accent", "rose");
    const base = toDocs(agreed);
    delete base["data/prefs"];
    delete base["data/extras"];
    olderSave(store, agreed, base);
    const back = readUserCopy(store, "u", DAY, store.kept[userKey("u")], here)!;
    expect(prefsOf(back).accent).toBe("rose");
    expect(extrasOf(back).gymName).toBe("Push day");
  });

  it("on a reload, with no window to ask, what the server last agreed stands in", () => {
    const store = memory();
    olderSave(store, agreed, toDocs(agreed));
    const back = readUserCopy(store, "u", DAY)!;
    expect(prefsOf(back).accent).toBe("teal");
    expect(extrasOf(back).gymName).toBe("Push day");
  });

  it("a copy that holds the documents is taken as it is", () => {
    const store = memory();
    const theirs = setPref(agreed, "accent", "amber");
    saveUserCopy(store, "u", theirs, toDocs(agreed), null);
    const back = readUserCopy(store, "u", DAY, store.kept[userKey("u")], setPref(agreed, "accent", "rose"))!;
    expect(prefsOf(back).accent).toBe("amber");
  });
});
