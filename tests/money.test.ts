import { describe, expect, it } from "vitest";
import { formatMoney } from "../src/lib/money";

describe("formatMoney", () => {
  it.each([
    [1250, "₹1,250"],
    [4.5, "₹4.50"],
    [120000, "₹1,20,000"],
    [0, "₹0"],
    [-10, "-₹10"],
    [-0.001, "₹0"],
    [1.999, "₹2"],
    [NaN, "₹0"],
  ])("%s -> %s", (n, out) => expect(formatMoney(n)).toBe(out));

  it("keeps paise when fixed and drops them when rounded", () => {
    expect(formatMoney(10, { fixed: true })).toBe("₹10.00");
    expect(formatMoney(41.6, { round: true })).toBe("₹42");
  });
});
