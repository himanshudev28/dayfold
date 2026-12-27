/* What the second look at the morning's fixes found: sentences that must read as before. */
import { describe, expect, it } from "vitest";
import { merge3 } from "../src/lib/cloud/merge";
import { parseQuickAdd } from "../src/lib/quickAdd";
import { withEnd } from "../src/lib/schedule";

const TODAY = "2026-12-27"; // a Sunday
const run = (text: string) => parseQuickAdd(text, "Auto", TODAY, 600);
const when = (text: string) => {
  const r = run(text) as { date?: string; time?: string };
  return `${r.date ?? ""} ${r.time ?? ""}`.trim();
};

describe("Quick Add", () => {
  it.each(["Paid invoice 4512", "Paid a visit to 22 Baker Street", "Spent 2 hrs on 100 emails", "Paid via 9876543210"])(
    "logs no money for: %s", (text) => expect(run(text).kind).not.toBe("expense"));
  it.each([["Spent 300", 300], ["Paid 450 for petrol", 450], ["Spent on groceries 850", 850]])("still logs: %s", (text, amount) =>
    expect(run(text)).toMatchObject({ kind: "expense", amount }));
  it.each([
    ["Buy night cream at 4", `${TODAY} 16:00`],
    ["Tea at 4 with night staff", `${TODAY} 16:00`],
    ["Book dinner table tomorrow at 10", "2026-12-28 10:00"],
    ["Order breakfast supplies at 5", `${TODAY} 17:00`],
    ["Dinner tomorrow at 8", "2026-12-28 20:00"],
    ["Party tomorrow night at 12", "2026-12-29 00:00"],
  ])("%s", (text, expected) => expect(when(text)).toBe(expected));
  it.each(["Amazon parcel received ₹850", "Parcel received COD ₹850", "Medicines got from Apollo ₹300"])("is a purchase: %s", (text) =>
    expect(run(text).kind).toBe("expense"));
  it.each(["Salary received ₹50000", "Got ₹500 from Ravi"])("is income: %s", (text) => expect(run(text).kind).toBe("needs-input"));
  it.each(["Call mom once in a week", "Gym 3 times in a week", "Water plants once in 2 days"])("keeps how often: %s", (text) =>
    expect(run(text)).toMatchObject({ kind: "task", title: text }));
  it.each(["Revise lectures 3-4 tomorrow", "Check FD rates at 7.25%"])("is a task: %s", (text) => expect(run(text).kind).toBe("task"));
  it("keeps the hours of a working day", () =>
    expect(run("Work 9-5 tomorrow")).toMatchObject({ kind: "event", time: "09:00", durationMin: 480 }));
});
describe("an event longer than an hour", () => {
  it("keeps its end in the title", () => {
    expect(withEnd("Work", "09:00", 480)).toBe("Work (until 17:00)");
    expect(withEnd("Work", "22:00", 480)).toBe("Work (until 06:00)");
    expect(withEnd("Lunch", "13:00", 60)).toBe("Lunch");
    expect(withEnd("Lunch")).toBe("Lunch");
  });
});

it("two devices taking XP back never go below level 1", () => {
  const at = (xp: number) => ({ level: 1, xp });
  expect(merge3(at(10), at(0), at(0))).toMatchObject({ level: 1, xp: 0 });
});
