import { describe, expect, it } from "vitest";
import { freeIn, lanes, minuteToPoint, pointToMinute, rowsFor } from "../src/lib/plan/bands";
import type { ScheduleBlock } from "../src/lib/types";

const block = (id: string, startMin: number, durationMin = 60): ScheduleBlock => ({
  id, title: id, startMin, durationMin, subtitle: "", tone: "blue", category: "Work",
});
const spans = (rows: { from: number; to: number }[]) => rows.map((r) => [r.from / 60, r.to / 60]);

describe("rowsFor", () => {
  it("has three rows of 6 hours, or six of 3", () => {
    expect(spans(rowsFor([], "desktop"))).toEqual([[6, 12], [12, 18], [18, 24]]);
    expect(spans(rowsFor([], "phone"))).toEqual([[6, 9], [9, 12], [12, 15], [15, 18], [18, 21], [21, 24]]);
  });

  it("widens the first row for an early block, and puts a block where it starts", () => {
    const rows = rowsFor([block("early", 270), block("noon", 720), block("over", 690, 120)], "desktop");
    expect(spans(rows)[0]).toEqual([4, 12]);
    expect(rows.map((r) => r.blocks.map((b) => b.id))).toEqual([["early", "over"], ["noon"], []]);
  });
});

describe("lanes", () => {
  const morning = { from: 360, to: 720 };

  it("shares a lane when blocks only touch", () => {
    expect(lanes([block("a", 360), block("b", 420)], 2, morning).count).toBe(1);
  });

  it("goes by the drawn width, never under 44px", () => {
    // 30 minutes drawn at 44px covers 50 minutes at this scale
    const pair = [block("a", 360, 30), block("b", 390, 30)];
    const narrow = lanes(pair, 318 / 360, morning);
    expect(narrow.boxes.a.width).toBe(44);
    expect([narrow.boxes.a.lane, narrow.boxes.b.lane, narrow.count]).toEqual([0, 1, 2]);
    expect(lanes(pair, 3, morning).count).toBe(1);
  });

  it("cuts at the end of the row, and keeps a late one inside it", () => {
    const { boxes } = lanes([block("long", 690, 120), block("last", 705, 15)], 1, morning);
    expect(boxes.long).toMatchObject({ left: 316, width: 44, continuesTo: 810 });
    expect(boxes.last).toMatchObject({ left: 316, width: 44, lane: 1 });
    expect(boxes.last).not.toHaveProperty("continuesTo");
    expect(lanes([block("a", 600, 180)], 2, morning).boxes.a).toMatchObject({ left: 480, width: 240, continuesTo: 780 });
  });
});

describe("points", () => {
  const rows = rowsFor([], "desktop");

  it("goes from a point to a quarter hour inside the row, and back", () => {
    expect(pointToMinute(rows[1], 0, 600)).toBe(720);
    expect(pointToMinute(rows[1], 110, 600)).toBe(780);
    expect(pointToMinute(rows[1], 900, 600)).toBe(1065);
    expect(pointToMinute(rows[1], -50, 600)).toBe(720);
    expect(pointToMinute(rows[1], 10, 0)).toBe(720);
    expect(minuteToPoint(rows, 780, 600)).toEqual({ row: 1, x: 100 });
    expect(minuteToPoint(rows, 720, 600)).toEqual({ row: 1, x: 0 });
    expect(minuteToPoint(rows, 300, 600)).toBeNull();
    expect(minuteToPoint(rows, 1440, 600)).toBeNull();
  });
});

describe("freeIn", () => {
  it("counts overlaps once, and a block running on from the row before", () => {
    const blocks = [block("over", 690, 90), block("a", 780), block("b", 810)];
    expect(freeIn(blocks, { from: 720, to: 1080 })).toBe(360 - 60 - 90);
    expect(freeIn([], { from: 360, to: 720 })).toBe(360);
  });
});
