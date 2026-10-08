import { describe, it, expect } from "vitest";
import { formatMoney } from "./format";

describe("formatMoney", () => {
  it("formats a USD amount from a decimal string", () => {
    expect(formatMoney({ amount: "19.99", currency: "USD" })).toBe("$19.99");
  });

  it("formats whole amounts with two decimal places", () => {
    expect(formatMoney({ amount: "12", currency: "USD" })).toBe("$12.00");
  });

  it("respects the provided locale/currency", () => {
    const formatted = formatMoney({ amount: "5.50", currency: "EUR" }, "de-DE");
    // Normal case: contains the amount and the euro symbol (exact spacing is
    // locale/runtime dependent, so assert on substrings).
    expect(formatted).toContain("5,50");
    expect(formatted).toContain("€");
  });
});
