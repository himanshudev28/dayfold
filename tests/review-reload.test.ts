import { describe, expect, it } from "vitest";
import { readUserCopy, userKey } from "../src/lib/cloud/copy";
import { mergeDocs } from "../src/lib/cloud/merge";
import { toDocs } from "../src/lib/cloud/shape";
import { writeReview } from "../src/lib/review/week";
import { createEmptyState } from "../src/lib/seed";
import type { PlannerState } from "../src/lib/types";

type Plans = Pick<PlannerState, "weeklyReviews">;
const today = "2026-12-23", M = "2026-12-21";
const agreed = createEmptyState(today);
const phone = toDocs(writeReview(agreed, M, { highlight: "Written on the phone", nextFocus: "Phone focus" }));
const merged = (local: ReturnType<typeof toDocs>) =>
  (mergeDocs(toDocs(agreed), local, { "data/plans": phone["data/plans"] })["data/plans"] as unknown as Plans).weeklyReviews[M];
const both = { word: "Calm", highlight: "Written on the phone", nextFocus: "Phone focus" };

describe("a review entry holding only a word", () => {
  const a = writeReview(agreed, M, { word: "Calm" });

  it("takes the other device's lines after a reload", () => {
    const value = JSON.stringify({ state: a, base: toDocs(agreed), cursor: { days: null, data: null }, inFlight: {}, device: "a" });
    const store = { getItem: (k: string) => (k === userKey("u") ? value : null), setItem: () => {}, removeItem: () => {} };
    const back = readUserCopy(store as never, "u", today)!;
    expect(back.weeklyReviews[M]).toEqual({ word: "Calm" });
    expect(merged(toDocs(back))).toEqual(both);
  });

  it("takes them when an older window has filled in blanks", () => {
    expect(merged(toDocs(writeReview(a, M, { highlight: "", nextFocus: "" })))).toEqual(both);
  });

  it("still lets a line cleared here stay cleared", () => {
    const base = writeReview(agreed, M, { highlight: "Old" });
    const out = mergeDocs(toDocs(base), toDocs(writeReview(base, M, { highlight: "" })), { "data/plans": toDocs(base)["data/plans"] });
    expect((out["data/plans"] as unknown as Plans).weeklyReviews[M].highlight).toBe("");
  });
});
