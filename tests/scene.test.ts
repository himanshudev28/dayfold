import { describe, expect, it } from "vitest";
import { greetingAt, sceneAt } from "../src/lib/scene";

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
