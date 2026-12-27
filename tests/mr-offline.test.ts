import { existsSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { addDays } from "@/lib/dates";
import { rollTo } from "@/lib/day";
import { nudgeCandidates } from "@/lib/nudges";
import { removeThisDevice } from "@/lib/push/device";
import { planReminders } from "@/lib/push/reminders";
import { createEmptyState } from "@/lib/seed";
import type { BillItem } from "@/lib/types";

it("public/sw.js only names files that exist, also after pdf.js was updated", () => {
  const named = readFileSync("public/sw.js", "utf8").match(/(?<=")\/(pdfjs|icons)\/[^"]+(?=")/g) ?? [];
  expect(named).toContain("/pdfjs/wasm/jbig2_nowasm_fallback.js");
  expect(named.filter((path) => !existsSync(`public${path}`))).toEqual([]);
});

it("public/sw.js stores every tab icon the page names", () => {
  const worker = readFileSync("public/sw.js", "utf8");
  const icons = readFileSync("src/app/layout.tsx", "utf8").match(/\/icons\/icon[^"]*/g) ?? [];
  expect(icons).toHaveLength(2);
  expect(icons.filter((path) => !worker.includes(`"${path}"`))).toEqual([]);
});

describe("a bill due at the start of next month", () => {
  const rent: BillItem = {
    id: "rent", name: "Rent", initial: "R", dueLabel: "", dueDay: 1, amount: 18000, paid: true, paidMonth: "2026-12", tone: "blue",
  };
  const planner = (day: string, patch: Partial<BillItem> = {}) =>
    rollTo({ ...createEmptyState("2026-12-28"), bills: [{ ...rent, ...patch }] }, day);
  const popUp = (day: string, patch?: Partial<BillItem>) =>
    nudgeCandidates(planner(day, patch), day, 12 * 60).filter((n) => n.kind === "bill").map((n) => `${n.title}: ${n.body}`);

  it("gets its early pop-ups, whatever was paid this month", () => {
    const days = Array.from({ length: 5 }, (_, n) => addDays("2026-12-28", n));
    const lines = [
      [],
      ["Rent due in 3 days: ₹18,000"],
      ["Rent due in 2 days: ₹18,000"],
      ["Rent due tomorrow: ₹18,000"],
      ["Rent due today: ₹18,000 · mark it paid in Money"],
    ];
    expect(days.map((day) => popUp(day))).toEqual(lines);
    expect(days.map((day) => popUp(day, { paid: false, paidMonth: undefined }))).toEqual(lines);
    expect(popUp("2026-12-31", { paidMonth: "2027-01" })).toEqual([]);
  });

  it("is not to be marked as paid yet: in Money that would change this month's", () => {
    const now = new Date(2026, 11, 28, 7).getTime();
    const bodies = planReminders(planner("2026-12-28"), now, ["bill"]).map((r) => `${r.title}: ${r.body}`);
    expect(bodies).toEqual(["Rent is due tomorrow: ₹18,000 · 1 Jan", "Rent is due today: ₹18,000 · 1 Jan · mark it paid in Money"]);
  });
});

describe("turning phone alerts off here", () => {
  /** A guest's browser, so Firebase is never loaded. */
  function browser(getNotifications: () => Promise<{ close: () => void }[]>, dropped = true) {
    const pushManager = { getSubscription: async () => ({ unsubscribe: async () => dropped }) };
    const registration = { pushManager, getNotifications };
    vi.stubGlobal("navigator", { onLine: true, serviceWorker: { getRegistration: async () => registration } });
  }
  afterEach(() => vi.unstubAllGlobals());

  // Signing out goes on even when the address could not be dropped
  it.each([true, false])("closes the alerts still on screen; address dropped: %s", async (dropped) => {
    const titles = ["Rent is due tomorrow", "Ana's birthday is today"];
    const closed: string[] = [];
    browser(async () => titles.map((title) => ({ close: () => void closed.push(title) })), dropped);
    expect(await removeThisDevice()).toBe(dropped);
    await vi.waitFor(() => expect(closed).toEqual(titles));
  });

  it.each([
    ["never answers", () => new Promise<never>(() => {})],
    ["fails", () => Promise.reject(new Error("no list"))],
  ])("neither waits nor fails when the list of those on screen %s", async (_, list) => {
    browser(list);
    expect(await removeThisDevice()).toBe(true);
  });
});
