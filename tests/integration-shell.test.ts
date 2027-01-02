/** The chime asks the "Sounds" switch before it makes any noise. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { playChime } from "../src/components/shared/ConfettiBurst";
import { SOUNDS_KEY } from "../src/lib/sounds";

afterEach(() => vi.unstubAllGlobals());

function page(stored: string | null) {
  const made = vi.fn();
  const node = () => ({
    connect: () => {},
    start: () => {},
    stop: () => {},
    frequency: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
    gain: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
  });
  class Context {
    currentTime = 0;
    destination = {};
    createOscillator = () => (made(), node());
    createGain = node;
  }
  vi.stubGlobal("window", {
    AudioContext: Context,
    localStorage: { getItem: (key: string) => (key === SOUNDS_KEY ? stored : null) },
  });
  return made;
}

describe("playChime", () => {
  it("makes no sound while Sounds is off", () => {
    const made = page("off");
    playChime();
    expect(made).not.toHaveBeenCalled();
  });

  it("chimes while Sounds is on", () => {
    const made = page(null);
    playChime();
    expect(made).toHaveBeenCalledTimes(1);
  });
});
