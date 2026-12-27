/* One bill, followed through the days: every place that speaks of it has to say the same. */
import { createElement, type ComponentType } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { buildItems } from "../src/components/views/CalendarView";
import { MoneyView } from "../src/components/views/MoneyView";
import { NeedsAttention } from "../src/components/views/TodayView";
import { addMonths, billDue, dueIn, paidUpTo, togglePaid } from "../src/lib/bills";
import { mergeDocs } from "../src/lib/cloud/merge";
import { fromDocs, toDocs } from "../src/lib/cloud/shape";
import { addDays, monthKey } from "../src/lib/dates";
import { rollTo, settle, tickBill } from "../src/lib/day";
import { nudgeCandidates } from "../src/lib/nudges";
import { planReminders } from "../src/lib/push/reminders";
import { createEmptyState } from "../src/lib/seed";
import type { BillItem, PlannerState } from "../src/lib/types";

const planner = vi.hoisted(() => ({ current: {} as object }));
vi.mock("@/lib/store", () => ({ usePlanner: () => planner.current }));

const bill = (patch: Partial<BillItem> = {}): BillItem => ({
  id: "b", name: "Rent", initial: "R", dueLabel: "", dueDay: 1, amount: 900, paid: false, tone: "blue", since: "2026-12-27", ...patch,
});
const start = (patch: Partial<BillItem> = {}, day = "2026-12-27"): PlannerState => ({ ...createEmptyState(day), bills: [bill(patch)] });
const pay = (s: PlannerState, id = "b") => tickBill(s, id);
const synced = (s: PlannerState) => fromDocs(structuredClone(toDocs(s)), s);
const clock = (day: string, hour = 7) => new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8)), hour);

const words = (View: ComponentType, state: PlannerState) => {
  planner.current = { state, todayKey: state.currentDate };
  return renderToString(createElement(View)).replace(/<!--.*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
};
const row = (s: PlannerState) => (s.bills[0].paid ? "Paid" : billDue(s.bills[0], s.currentDate).label);
/** The bill's entry in the Calendar for each month from the one before to two after. */
const entries = (s: PlannerState) => {
  const months = [-1, 0, 1, 2].map((n) => addMonths(monthKey(s.currentDate), n));
  const saved = months.map((m) => ({
    id: `e-${m}`, date: dueIn(s.bills[0], m), title: "Rent", category: "Money" as const, tone: "sun" as const, kind: "bill" as const, billId: "b",
  }));
  const read = (state: PlannerState) => {
    const items = buildItems(state, s.currentDate, months);
    return months.map((m) => {
      const { done, tickable } = items.get(dueIn(s.bills[0], m))?.find((i) => i.billId === "b" || i.id === "b") ?? { done: null, tickable: false };
      return { month: m, done, tickable };
    });
  };
  // Drawn from the bill itself, and from entries saved in the calendar
  return { drawn: read(s).slice(1), saved: read({ ...s, calendarEvents: saved }) };
};
const popUps = (s: PlannerState) => nudgeCandidates(s, s.currentDate, 720).filter((n) => n.kind === "bill");
const alerts = (s: PlannerState) => planReminders(s, clock(s.currentDate).getTime(), ["bill"]);

describe("every place says the same about a bill", () => {
  const kinds = [undefined, "2026-10-01", "2026-12-27"].flatMap((since) => [1, 2, 15, 27, 31].map((dueDay) => ({ since, dueDay })));

  it.each(kinds)("due on day $dueDay, tracked since $since", (kind) => {
    for (let seed = 1; seed <= 2; seed++) {
      let state = start(kind);
      for (let n = 0; n < 75; n++) {
        state = rollTo(state, addDays("2026-12-27", n));
        const today = state.currentDate;
        const at = `${today}, seed ${seed}`;
        const upTo = paidUpTo(state.bills[0], today);
        expect(state.bills[0].paid, at).toBe(upTo >= monthKey(today));

        const { saved, ...read } = entries(state);
        // None is drawn for a date from before the bill was added
        const before = (e: { month: string }) => dueIn(state.bills[0], e.month) < (kind.since ?? "");
        expect(read.drawn.filter(before).every((e) => e.done === null), at).toBe(true);
        const drawn = read.drawn.filter((e) => !before(e));
        for (const e of [...drawn, ...saved]) expect(e.done, `${at} ${e.month}`).toBe(e.month <= upTo);
        expect(drawn, at).toEqual(saved.slice(1).filter((e) => !before(e)));

        // A pop-up or an alert is only ever about a date the Calendar shows as open
        const open = [0, 1, 2, 3].map((d) => addDays(today, d)).filter((d) => dueIn(state.bills[0], monthKey(d)) === d && monthKey(d) > upTo);
        expect(popUps(state).length, at).toBe(open.length ? 1 : 0);
        expect(alerts(state).filter((a) => a.id.endsWith(today)).length, at).toBe(open.filter((d) => d <= addDays(today, 1)).length);

        // A tick changes the one entry that offers it, and nothing else
        const ticked = pay(state);
        const after = entries(ticked).saved;
        const offered = saved.filter((e) => e.tickable).map((e) => e.month);
        const changed = after.filter((e, i) => e.done !== saved[i].done).map((e) => e.month);
        expect(offered.length, at).toBeLessThanOrEqual(1);
        for (const m of offered) expect(changed, at).toContain(m);
        if (ticked.bills[0].paidMonth === offered[0]) expect(row(ticked), at).not.toBe(row(state));
        // "Mark it paid in Money" is said when that is what Money then does
        for (const n of popUps(state)) expect(n.body.includes("mark it paid"), at).toBe(popUps(ticked).length === 0);
        // Taken back, everything is as it was
        if (ticked.bills[0].paid && !state.bills[0].paid) {
          const back = pay(ticked);
          expect(toDocs(back), at).toEqual(toDocs(state));
          expect(row(back), at).toBe(row(state));
          expect(entries(back), at).toEqual(entries(state));
        }
        expect(row(synced(state)), at).toBe(row(state));
        expect(toDocs(synced(state)), at).toEqual(toDocs(state));
        if ((n * 7 + seed * 5) % (5 + seed * 8) === 0) state = ticked;
      }
    }
  });

  it("on the pages themselves", () => {
    const early = rollTo(pay(start()), "2027-01-01");
    expect(words(MoneyView, early)).toContain("Paid for this cycle · ₹900");
    expect(words(MoneyView, early)).toContain("Every bill is paid");
    expect(words(NeedsAttention, early)).not.toContain("Rent");
    const missed = rollTo(start({ dueDay: 28 }), "2027-01-01");
    for (const View of [MoneyView, NeedsAttention]) expect(words(View, missed)).toContain("Overdue by 4 days");
    const late = pay(missed);
    expect(words(MoneyView, late)).toContain("Due in 27 days");
    expect(words(NeedsAttention, late)).not.toContain("Rent");
  });
});

describe("taking a payment back", () => {
  it("brings back months that were missed", () => {
    const missed = bill({ dueDay: 15, since: "2026-08-01", paidMonth: "2026-09" });
    const paid = togglePaid(missed, "2026-12-27");
    expect(paid).toMatchObject({ paid: true, paidMonth: "2026-12" });
    expect(togglePaid(paid, "2026-12-27")).toEqual(missed);
    // Also on another device, and after a few days
    const there = rollTo(synced({ ...start(), bills: [paid] }), "2026-12-30");
    expect(pay(there).bills[0]).toEqual(missed);
  });

  it("works when the clock had run ahead", () => {
    const ahead = pay(rollTo(start({ dueDay: 28 }), "2027-03-28"));
    const right = rollTo(ahead, "2026-12-29");
    expect(right.bills[0].paid).toBe(true);
    expect(pay(right).bills[0].paid).toBe(false);
  });
});

describe("a planner saved by an older version", () => {
  it("keeps an early payment, also when the 1st has already passed there", () => {
    // It saved the month of the tap, and called the bill unpaid from the 1st
    const paid = start({ paid: true, paidMonth: "2026-12" });
    expect(row(rollTo(paid, "2027-01-02"))).toBe("Paid");
    const later = { ...start({ paid: false, paidMonth: "2026-12" }, "2027-01-02") };
    const opened = settle(later, clock("2027-01-02"), () => "2027-01-02");
    expect(row(opened)).toBe("Paid");
    expect(row(synced(later))).toBe("Paid");
    expect(row(rollTo(opened, "2027-02-01"))).toBe("Due today");
  });

  it("without months or a first day still loads, and is left alone when nothing is wrong", () => {
    const old = start({ paid: true, paidMonth: undefined, since: undefined });
    expect(settle(old, clock("2026-12-27"), () => "2026-12-27")).toBe(old);
    expect(row(synced(old))).toBe("Paid");
    expect(row(rollTo(old, "2027-01-01"))).toBe("Due today");
  });
});

describe("two devices", () => {
  const both = { ...start(), bills: [bill(), bill({ id: "e", name: "Electricity", dueDay: 28 })] };
  const base = toDocs(both);
  const merged = (a: PlannerState, b: PlannerState) =>
    [fromDocs(mergeDocs(base, toDocs(a), toDocs(b)), both), fromDocs(mergeDocs(base, toDocs(b), toDocs(a)), both)];

  it("keep what each of them paid", () => {
    for (const s of merged(pay(both, "b"), pay(both, "e"))) {
      expect(s.bills.map((b) => [b.paid, b.paidMonth])).toEqual([[true, "2027-01"], [true, "2026-12"]]);
    }
    for (const s of merged(pay(both, "b"), pay(both, "b"))) expect(s.bills[0]).toMatchObject({ paid: true, paidMonth: "2027-01" });
  });

  it("agree on an early payment made on one that still has the older version", () => {
    const old = structuredClone(base);
    (old["data/money"].bills as { items: Record<string, Record<string, string>> }).items.b.paidMonth = "2026-12";
    for (const docs of [mergeDocs(base, toDocs(pay(both, "e")), old), mergeDocs(base, old, toDocs(pay(both, "e")))]) {
      const s = fromDocs(docs, both);
      expect(s.bills.map((b) => b.paid)).toEqual([true, true]);
      expect(rollTo(s, "2027-01-01").bills.map((b) => b.paid)).toEqual([true, false]);
      expect(toDocs(synced(s))).toEqual(toDocs(s));
    }
  });
});
