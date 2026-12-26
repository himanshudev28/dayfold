import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { subscribeClock } from "../src/lib/clock";
import { createWriter } from "../src/lib/writer";

/** Just enough of a page for the clock. */
function page() {
  const target = () => {
    const on = new Map<string, () => void>();
    return {
      addEventListener: (name: string, f: () => void) => void on.set(name, f),
      removeEventListener: (name: string) => void on.delete(name),
      emit: (name: string) => on.get(name)?.(),
      size: () => on.size,
    };
  };
  const doc = Object.assign(target(), { visibilityState: "visible" });
  const win = target();
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", win);
  return { doc, win };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 26, 9, 0, 30, 400));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("clock", () => {
  it("shares one timer, on the second and on the minute", () => {
    const { doc, win } = page();
    const second = vi.fn();
    const minute = vi.fn(() => new Date().getSeconds());
    const a = subscribeClock(1000, second);
    const b = subscribeClock(60000, minute);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(600);
    expect(second).toHaveBeenCalledTimes(1);
    a();
    second.mockClear();
    minute.mockClear();
    vi.advanceTimersByTime(29000);
    expect(minute).toHaveBeenCalledTimes(1);
    expect(minute.mock.results[0].value).toBe(0); // exactly on the minute
    expect(second).not.toHaveBeenCalled();
    b();
    expect(vi.getTimerCount()).toBe(0);
    expect([doc.size(), win.size()]).toEqual([0, 0]);
  });

  it("stops while hidden and catches up on return", () => {
    const { doc } = page();
    const tick = vi.fn();
    const stop = subscribeClock(1000, tick);
    doc.visibilityState = "hidden";
    doc.emit("visibilitychange");
    vi.advanceTimersByTime(10000);
    expect(tick).not.toHaveBeenCalled();
    doc.visibilityState = "visible";
    doc.emit("visibilitychange");
    expect(tick).toHaveBeenCalledTimes(1);
    stop();
  });
});

describe("writer", () => {
  it("writes once per burst", () => {
    const write = vi.fn();
    const writer = createWriter(write);
    for (let i = 0; i < 20; i += 1) {
      writer.schedule();
      vi.advanceTimersByTime(50);
    }
    expect(write).not.toHaveBeenCalled();
    vi.advanceTimersByTime(300);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it("does not put off writing for ever", () => {
    const write = vi.fn();
    const writer = createWriter(write);
    for (let i = 0; i < 40; i += 1) {
      writer.schedule();
      vi.advanceTimersByTime(100);
    }
    expect(write.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("flushes a waiting write at once, and only then", () => {
    const write = vi.fn();
    const writer = createWriter(write);
    writer.flush();
    expect(write).not.toHaveBeenCalled();
    writer.schedule();
    writer.flush();
    expect(write).toHaveBeenCalledTimes(1);
    writer.schedule();
    writer.cancel();
    vi.advanceTimersByTime(5000);
    expect(write).toHaveBeenCalledTimes(1);
  });
});
