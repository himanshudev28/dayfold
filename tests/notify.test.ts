import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Notify = typeof import("../src/lib/notify");
const KEY = "dayfold_notifications";

/** A page with its own storage; `blocked` throws on every use, as private modes do. */
async function page(stored: string | null = null, blocked = false) {
  const store = new Map<string, string>(stored === null ? [] : [[KEY, stored]]);
  const target = new EventTarget();
  const refuse = () => {
    throw new Error("blocked");
  };
  vi.stubGlobal(
    "window",
    Object.assign(target, {
      localStorage: {
        getItem: blocked ? refuse : (k: string) => store.get(k) ?? null,
        setItem: blocked ? refuse : (k: string, v: string) => void store.set(k, v),
      },
    }),
  );
  vi.resetModules();
  const notify: Notify = await import("../src/lib/notify");
  /** Another tab wrote `value`; a null key means it cleared everything. */
  const otherTab = (value: string | null, key: string | null = KEY) => {
    if (value === null) store.delete(KEY);
    else store.set(KEY, value);
    target.dispatchEvent(Object.assign(new Event("storage"), { key }));
  };
  return { ...notify, saved: () => JSON.parse(store.get(KEY) ?? "null"), otherTab };
}

beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllGlobals());

describe("notification choices", () => {
  it("starts with every website pop-up on, and the phone off with four kinds ready", async () => {
    const { getPrefs, allows, KINDS, DEFAULT_PREFS } = await page();
    expect(getPrefs()).toEqual(DEFAULT_PREFS);
    expect(KINDS.filter((k) => allows(getPrefs(), "site", k))).toEqual(KINDS);
    expect(KINDS.filter((k) => allows(getPrefs(), "phone", k))).toEqual([]);
    const phoneOn = { ...getPrefs(), phone: { ...getPrefs().phone, on: true } };
    expect(KINDS.filter((k) => allows(phoneOn, "phone", k))).toEqual(["block", "task", "bill", "birthday"]);
  });

  it.each(["", "{", "null", "7", '"x"', "[]", "{}", '{"site":null,"phone":4}', '{"site":{"on":"no","off":"water"}}'])(
    "falls back to the defaults for damaged storage: %s",
    async (stored) => {
      const { getPrefs, DEFAULT_PREFS } = await page(stored);
      expect(getPrefs()).toEqual(DEFAULT_PREFS);
    },
  );

  it("keeps the good half of half-damaged storage", async () => {
    const { getPrefs, DEFAULT_PREFS } = await page('{"site":{"on":false,"off":["water"]},"phone":"?"}');
    expect(getPrefs()).toEqual({ site: { on: false, off: ["water"] }, phone: DEFAULT_PREFS.phone });
  });

  it("drops unknown and repeated kinds", async () => {
    const { readPrefs } = await page();
    const stored = { site: { on: true, off: ["water", "water", "weather", 3, null, "__proto__"] } };
    expect(readPrefs(JSON.stringify(stored)).site).toEqual({ on: true, off: ["water"] });
  });

  it("switches one kind on one channel, and back", async () => {
    const { setKind, getPrefs, allows, saved } = await page();
    setKind("site", "water", false);
    setKind("site", "water", false);
    expect(saved().site).toEqual({ on: true, off: ["water"] });
    expect(allows(getPrefs(), "site", "water")).toBe(false);
    expect(allows(getPrefs(), "site", "bill")).toBe(true);
    setKind("phone", "water", true);
    expect(saved().phone.off).toEqual(["habit", "focus", "plant"]);
    setKind("site", "water", true);
    expect(saved().site).toEqual({ on: true, off: [] });
  });

  it("keeps each kind's choice while the main switch is off", async () => {
    const { setChannel, setKind, getPrefs, allows, saved, KINDS } = await page();
    setKind("site", "habit", false);
    setChannel("site", false);
    expect(KINDS.some((k) => allows(getPrefs(), "site", k))).toBe(false);
    setChannel("site", true);
    expect(saved().site).toEqual({ on: true, off: ["habit"] });
    expect(saved().phone.on).toBe(false);
  });

  it("does not change the defaults themselves", async () => {
    const { setKind, setChannel, DEFAULT_PREFS } = await page();
    const before = structuredClone(DEFAULT_PREFS);
    setKind("phone", "plant", true);
    setKind("site", "task", false);
    setChannel("phone", true);
    expect(DEFAULT_PREFS).toEqual(before);
  });

  it("reads back what it saved after a reload", async () => {
    const first = await page();
    first.setKind("site", "focus", false);
    first.setChannel("phone", true);
    const again = await page(JSON.stringify(first.saved()));
    expect(again.getPrefs()).toEqual(first.getPrefs());
  });

  it("still switches while the page is open when storage is blocked", async () => {
    const { getPrefs, setKind, setChannel, DEFAULT_PREFS } = await page(null, true);
    expect(getPrefs()).toEqual(DEFAULT_PREFS);
    setKind("site", "bill", false);
    setChannel("phone", true);
    expect(getPrefs().site.off).toEqual(["bill"]);
    expect(getPrefs().phone.on).toBe(true);
  });

  it("tells listeners about changes here and in another tab, until they stop", async () => {
    const { getPrefs, setKind, watchPrefs, otherTab, DEFAULT_PREFS } = await page();
    const heard = vi.fn();
    const stop = watchPrefs(heard);
    setKind("site", "water", false);
    expect(heard).toHaveBeenCalledTimes(1);
    otherTab('{"site":{"on":false,"off":[]}}');
    expect(heard).toHaveBeenCalledTimes(2);
    expect(getPrefs().site).toEqual({ on: false, off: [] });
    otherTab("{}", "something_else");
    expect(heard).toHaveBeenCalledTimes(2);
    otherTab(null, null);
    expect(getPrefs()).toEqual(DEFAULT_PREFS);
    stop();
    setKind("site", "water", true);
    otherTab(null);
    expect(heard).toHaveBeenCalledTimes(3);
  });
});
