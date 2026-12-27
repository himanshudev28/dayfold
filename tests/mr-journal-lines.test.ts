import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/store", () => ({ usePlanner: () => ({}) }));
import { addLines } from "../src/components/views/JournalView";

describe("good things typed while others arrive from another device", () => {
  it("keeps both, wherever they were typed", () => {
    expect(addLines(["laptop one", "laptop two", ""], ["", "", "phone three"])).toEqual(["laptop one", "laptop two", "phone three"]);
    expect(addLines(["laptop one", "", ""], ["phone one", "", ""])).toEqual(["laptop one", "phone one", ""]);
  });
  it("is just the typed lines when nothing was kept, and never doubles one", () => {
    expect(addLines([], [" a ", "", "b"])).toEqual(["a", "", "b"]);
    expect(addLines(["a", "", ""], ["a", "", ""])).toEqual(["a", "", ""]);
  });
  it("lets the typed line win only when all three are taken", () => {
    expect(addLines(["a", "b", "c"], ["", "x", ""])).toEqual(["a", "x", "c"]);
  });
});
