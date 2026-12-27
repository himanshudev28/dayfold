import { describe, expect, it } from "vitest";
import { parseQuickAdd } from "../src/lib/quickAdd";

// Saturday 26 December 2026, 10:00
const TODAY = "2026-12-26";
const run = (text: string, mode = "Auto", now = 600, today = TODAY) => parseQuickAdd(text, mode, today, now);
/** "title|date|time", or the kind when it is not an event. */
const event = (text: string, now = 600, today = TODAY, mode = "Auto") => {
  const r = run(text, mode, now, today);
  return r.kind === "event" ? `${r.title}|${r.date}|${r.time ?? ""}` : r.kind;
};
/** "amount label", or the kind when it is not an expense. */
const spend = (text: string, mode = "Expense") => {
  const r = run(text, mode);
  return r.kind === "expense" ? `${r.amount} ${r.label}` : r.kind;
};

describe("times written with a dot", () => {
  it.each([
    ["Train at 5.10pm", "Train|2026-12-26|17:10"],
    ["Meeting 4.05pm", "Meeting|2026-12-26|16:05"],
    ["Call mum at 6.30pm", "Call mum|2026-12-26|18:30"],
    ["Call mum at 6.30 p.m.", "Call mum|2026-12-26|18:30"],
    ["Call mum at 6.30", "Call mum|2026-12-26|18:30"],
    ["Gym tomorrow,6pm", "Gym|2026-12-27|18:00"],
  ])("%s", (text, expected) => {
    expect(event(text)).toBe(expected);
  });
  it("reads every minute of the hour", () => {
    for (let m = 0; m < 60; m++) {
      const mm = String(m).padStart(2, "0");
      expect(event(`Train at 5.${mm}pm`)).toBe(`Train|2026-12-26|17:${mm}`);
    }
  });
  it("does not end up as the amount spent", () => {
    expect(spend("chai 20 at 5.30pm")).toBe("20 chai");
    expect(spend("Dinner 450 6.30pm")).toBe("450 Dinner");
    expect(spend("Coffee at 4.50")).toBe("4.5 Coffee");
  });
  it("allows a full stop or comma after the hour", () => {
    expect(event("Call mum tomorrow at 6.")).toBe("Call mum|2026-12-27|18:00");
    expect(event("Call mum tomorrow at 6,")).toBe("Call mum|2026-12-27|18:00");
    expect(event("Call mum at 6, then shop")).toBe("Call mum, then shop|2026-12-26|18:00");
    expect(run("Call Dr.")).toEqual({ kind: "task", title: "Call Dr." });
  });
});
