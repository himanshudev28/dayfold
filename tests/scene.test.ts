import { describe, expect, it } from "vitest";
import { sceneAt } from "../src/lib/scene";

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
