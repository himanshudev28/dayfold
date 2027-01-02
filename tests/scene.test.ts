import { describe, expect, it } from "vitest";
import { greetingAt, heroLines, sceneAt, sunSpot } from "../src/lib/scene";

describe("sceneAt", () => {
  it.each([
    ["00:00", "night"],
    ["05:29", "night"],
    ["05:30", "dawn"],
    ["07:59", "dawn"],
    ["08:00", "day"],
    ["17:29", "day"],
    ["17:30", "dusk"],
    ["20:29", "dusk"],
    ["20:30", "night"],
    ["23:59", "night"],
  ])("%s is %s", (time, scene) => {
    const [h, m] = time.split(":").map(Number);
    expect(sceneAt(h * 60 + m)).toBe(scene);
  });
});

describe("greetingAt", () => {
  it.each([
    ["00:00", "Good night"],
    ["01:03", "Good night"],
    ["05:29", "Good night"],
    ["05:30", "Good morning"],
    ["11:59", "Good morning"],
    ["12:00", "Good afternoon"],
    ["16:59", "Good afternoon"],
    ["17:00", "Good evening"],
    ["20:29", "Good evening"],
    ["20:30", "Good night"],
    ["23:59", "Good night"],
  ])("%s is %s", (time, greeting) => {
    const [h, m] = time.split(":").map(Number);
    expect(greetingAt(h * 60 + m)).toBe(greeting);
  });
});

describe("sunSpot", () => {
  it("crosses from left to right by day and is highest at the middle of it", () => {
    expect(sunSpot(5.5)).toEqual({ x: 680, y: 420 });
    expect(sunSpot(13)).toEqual({ x: 770, y: 340 });
    expect(sunSpot(20.25).x).toBeGreaterThan(sunSpot(13).x);
  });

  it("keeps the moon going across midnight", () => {
    expect(sunSpot(20.5)).toEqual({ x: 760, y: 320 });
    expect(sunSpot(0).x).toBeGreaterThan(sunSpot(23).x);
    expect(sunSpot(5)).toEqual({ x: 873, y: 313 });
  });
});

describe("heroLines", () => {
  const day = { left: 2, planned: 5, noun: "block", habits: 6, habitsLeft: 1 };

  it("says what is left of the day", () => {
    expect(heroLines(day)).toEqual([
      "2 blocks to go. You've got this.",
      "1 habit left to tick. Small ones count.",
    ]);
  });

  it("tells a finished plan from an empty one, and skips habits when there are none", () => {
    expect(heroLines({ ...day, left: 0, habitsLeft: 0 })).toEqual([
      "The plan is done. Anything else is a bonus.",
      "Every habit ticked. Lovely work.",
    ]);
    expect(heroLines({ ...day, left: 0, planned: 0, habits: 0, habitsLeft: 0 })).toEqual([
      "Nothing planned. The day is yours.",
    ]);
  });
});
