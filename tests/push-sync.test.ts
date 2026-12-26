/*
 * When PushSync may send reminder lists: the real component beside the real sync
 * engine, with a few lines of React. And that signing out removes the device first.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const react = vi.hoisted(() => {
  let slots: unknown[] = [];
  let i = 0;
  let effects: (() => void)[] = [];
  return {
    useState(init: unknown) {
      const k = i++;
      if (!(k in slots)) slots[k] = typeof init === "function" ? (init as () => unknown)() : init;
      return [slots[k], (v: unknown) => { slots[k] = v; }];
    },
    useRef(v: unknown) {
      const k = i++;
      return (slots[k] ??= { current: v });
    },
    useMemo: (f: () => unknown) => f(),
    useCallback: (f: unknown) => f,
    useSyncExternalStore: (_subscribe: unknown, get: () => unknown) => get(),
    useEffect(f: () => void | (() => void), deps?: unknown[]) {
      const k = i++;
      const old = slots[k] as { deps?: unknown[]; clean?: () => void } | undefined;
      if (!old || !deps || deps.some((d, j) => d !== old.deps![j])) {
        effects.push(() => {
          old?.clean?.();
          slots[k] = { deps, clean: f() ?? undefined };
        });
      }
    },
    render<T>(hook: () => T) {
      i = 0;
      effects = [];
      const out = hook();
      effects.forEach((e) => e());
      return out;
    },
    reset() { slots = []; },
  };
});
vi.mock("react", () => react);

const app = vi.hoisted(() => ({
  planner: {} as Record<string, unknown>,
  /** The unpaid bills in each planner that was sent. */
  sent: [] as string[][],
  calls: [] as string[],
  removed: true,
}));
vi.mock("../src/lib/store", () => ({ usePlanner: () => app.planner }));
vi.mock("../src/lib/cloud/client", () => ({ cloudConfigured: () => true, getCloud: async () => ({ db: null }) }));
vi.mock("../src/lib/cloud/auth", async (original) => ({
  ...(await original<typeof import("../src/lib/cloud/auth")>()),
  wasSignedIn: () => true,
  signOutUser: async () => void app.calls.push("signOutUser"),
}));
vi.mock("../src/lib/push/device", async (original) => ({
  ...(await original<typeof import("../src/lib/push/device")>()),
  pushConfigured: () => true,
  syncDevices: async (_uid: string, state: { bills: { id: string; paid: boolean }[] }) => {
    app.sent.push(state.bills.filter((b) => !b.paid).map((b) => b.id));
  },
  removeThisDevice: async () => {
    app.calls.push("removeThisDevice");
    return app.removed;
  },
}));

import { useCloudSync } from "../src/lib/cloud/useCloudSync";
import { allows, getPrefs, setChannel, setKind } from "../src/lib/notify";
import { STORAGE_KEY } from "../src/lib/persist";
import { PushSync } from "../src/lib/push/client";
import { createEmptyState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";
import { createCloud, memory, micro, type Client } from "./helpers/cloud";

const TODAY = "2027-03-10";
const bill = (id: string, dueDay: number) => ({
  id, name: id, initial: "x", dueLabel: "", dueDay, amount: 5, paid: false, tone: "blue" as const,
});
const pay = (id: string) => (s: PlannerState) => ({
  ...s, bills: s.bills.map((b) => (b.id === id ? { ...b, paid: true, paidMonth: "2027-03" } : b)),
});

let visibility: "visible" | "hidden";
let heard: Record<string, Set<() => void>>;
const target = {
  addEventListener: (name: string, f: () => void) => void (heard[name] ??= new Set()).add(f),
  removeEventListener: (name: string, f: () => void) => void heard[name]?.delete(f),
};
const send = (name: string) => [...(heard[name] ?? [])].forEach((f) => f());

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2027, 2, 10, 9));
  [visibility, heard] = ["visible", {}];
  Object.assign(app, { sent: [], calls: [], removed: true });
  vi.stubGlobal("window", { localStorage: memory(), ...target });
  vi.stubGlobal("document", { get visibilityState() { return visibility; }, ...target });
  vi.stubGlobal("navigator", { onLine: true });
  vi.stubGlobal("Notification", { permission: "granted" });
  react.reset();
  setChannel("phone", true);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("PushSync sends only what sync has just confirmed", () => {
  let laptop: Client;
  let phone: Client;

  const render = () => {
    app.planner = { state: laptop.state, owner: "u", account: { uid: "u" }, ...laptop.report };
    react.render(PushSync);
  };
  const wait = async (seconds: number) => {
    for (let left = seconds * 1000; left > 0; left -= 500) {
      await vi.advanceTimersByTimeAsync(Math.min(500, left));
      render();
    }
  };
  /** As in the page: PushSync hears it first, then the engine. */
  const look = async (next: "visible" | "hidden") => {
    visibility = next;
    send("visibilitychange");
    laptop.visible = next === "visible";
    laptop.engine.wake();
    await micro();
    render();
  };
  const pull = async () => {
    await laptop.pull();
    render();
  };
  /** A change that is not synced, so that only the lists have to be sent. */
  const flipSwitch = () => {
    setKind("phone", "water", !allows(getPrefs(), "phone", "water"));
    render();
  };
  const phonePays = async (id: string) => {
    phone.edit(pay(id));
    await vi.advanceTimersByTimeAsync(3000);
    await phone.ack();
  };

  beforeEach(async () => {
    const cloud = createCloud({ bills: [bill("rent", 12), bill("gym", 14)] }, TODAY);
    [laptop, phone] = [cloud.device(), cloud.device()];
    await phone.pull();
    render();
    await wait(0.5);
  });
  const opened = async () => {
    await pull();
    await wait(10);
    expect(app.sent).toEqual([["rent", "gym"]]);
    app.sent = [];
  };

  it("after opening: once, and only when the first answer is here", async () => {
    await phonePays("rent");
    await wait(30); // a slow connection
    expect(app.sent).toEqual([]);
    await pull();
    await wait(120);
    expect(app.sent[0]).toEqual(["gym"]);
    expect(app.sent).toHaveLength(1);
  });

  it("a tab hidden for an hour and shown for a moment sends nothing old", async () => {
    await opened();
    await look("hidden");
    await wait(3600);
    await phonePays("rent");
    await look("visible");
    expect(laptop.report?.syncStatus).toBe("saved"); // it says so before it has asked
    await wait(0.2);
    await look("hidden");
    await wait(120);
    expect(app.sent).toEqual([]);
  });

  it("shown again with a slow answer: waits for it", async () => {
    await opened();
    await look("hidden");
    await wait(3600);
    await phonePays("rent");
    await look("visible");
    await wait(40);
    expect(app.sent).toEqual([]);
    await pull();
    await wait(1);
    expect(app.sent).toEqual([["gym"]]);
  });

  it("back online: waits for the server again", async () => {
    await opened();
    laptop.connect(false);
    render();
    await wait(600);
    await phonePays("rent");
    laptop.connect(true);
    flipSwitch();
    await wait(70);
    expect(app.sent).toEqual([]);
    await pull();
    await wait(70);
    expect(app.sent.at(-1)).toEqual(["gym"]);
  });

  it("after a sync error: waits for the server again", async () => {
    await opened();
    laptop.listeners.filter((l) => l.alive).forEach((l) => l.onError({ code: "internal" }));
    render();
    expect(laptop.report?.syncStatus).toBe("error");
    await phonePays("rent");
    flipSwitch();
    await wait(130); // the engine has tried again, without an answer yet
    expect([laptop.report?.syncStatus, app.sent]).toEqual(["saved", []]);
    await pull();
    await wait(70);
    expect(app.sent.at(-1)).toEqual(["gym"]);
  });

  it("a bill paid just before leaving goes out as soon as it is saved", async () => {
    await opened();
    laptop.edit(pay("gym"));
    render();
    await look("hidden");
    expect(app.sent).toEqual([]); // the planner itself is on its way
    await laptop.ack();
    render();
    await wait(1);
    expect(app.sent).toEqual([["rent"]]);
    await wait(3600);
    expect(app.sent).toHaveLength(1);
  });

  it("a change on a page that is away sends nothing", async () => {
    await opened();
    await look("hidden");
    await wait(3600);
    laptop.state = { ...laptop.state, bills: [] };
    render();
    await wait(120);
    expect(app.sent).toEqual([]);
  });
});

describe("signing out", () => {
  const signOut = async (force: boolean) => {
    const stateRef = { current: createEmptyState(TODAY) };
    const api = react.render(() => useCloudSync({
      hydrated: false, state: stateRef.current, stateRef, setState() {}, keyRef: { current: STORAGE_KEY },
      canSave: { current: true }, writer: { flush() {}, cancel() {} }, onSwap() {}, notify() {},
    }));
    return api.signOut(force);
  };
  it.each([false, true])("removes the device while still signed in (forced: %s)", async (force) => {
    expect(await signOut(force)).toMatchObject({ ok: true });
    expect(app.calls).toEqual(["removeThisDevice", "signOutUser"]);
  });
  it("goes on when the device could not be removed", async () => {
    app.removed = false;
    expect(await signOut(true)).toMatchObject({ ok: true });
    expect(app.calls).toEqual(["removeThisDevice", "signOutUser"]);
  });
});
