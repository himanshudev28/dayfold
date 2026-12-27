/* A device whose clock is years off: the server takes only the days from 2020 to 2099. */
import { expect, it } from "vitest";
import { toKey } from "../src/lib/dates";
import { blankRecord, settle } from "../src/lib/day";
import { createEmptyState, createInitialState } from "../src/lib/seed";

it("a date the server would not take keeps the current day", () => {
  const s = createInitialState("2026-12-26");
  for (const at of [new Date(1970, 0, 1), new Date(2015, 0, 1), new Date(2019, 11, 31), new Date(2100, 0, 1)]) expect(settle(s, at, toKey)).toBe(s);
  expect(settle(s, new Date(2020, 0, 1), toKey).currentDate).toBe("2020-01-01");
  expect(settle(s, new Date(2099, 11, 31), toKey).currentDate).toBe("2099-12-31");
});
it("days made that way before are moved, not dropped", () => {
  const wet = (date: string, waterGlasses: number) => ({ ...blankRecord(date), waterGlasses });
  const first = createInitialState("2026-12-26");
  const days = { ...first.days, "2015-01-01": wet("2015-01-01", 1), "2016-05-05": wet("2016-05-05", 2), "2020-01-02": wet("2020-01-02", 3), "2101-01-01": wet("2101-01-01", 4) };
  const n = settle({ ...first, days }, new Date(2026, 11, 26, 9), toKey);
  expect(n.days).toEqual({
    ...first.days, "2020-01-01": wet("2020-01-01", 1), "2020-01-02": wet("2020-01-02", 3), "2020-01-03": wet("2020-01-03", 2), "2099-12-31": wet("2099-12-31", 4),
  });
  expect(settle(n, new Date(2026, 11, 26, 9), toKey)).toBe(n);
});
it("a planner that began under a wrong clock goes on, and is put right with the clock", () => {
  const s = { ...createEmptyState("2015-01-01"), waterGlasses: 3 };
  const next = settle(s, new Date(2015, 0, 2), toKey);
  expect([next.currentDate, next.days["2015-01-01"].waterGlasses]).toEqual(["2015-01-02", 3]);
  const right = settle(next, new Date(2026, 11, 26), toKey);
  expect(right.currentDate).toBe("2026-12-26");
  expect(right.days["2020-01-01"].waterGlasses).toBe(3);
  expect(Object.keys(right.days).filter((k) => k < "2020")).toEqual([]);
});
