import { describe, expect, it } from "vitest";

import { convertMinor, scaledRate, type Rates } from "./fx";
import { meetsMinimum, requestMinimumIn } from "./request-minimum";

const rates: Rates = { ARS: scaledRate("1542.5")!, CLP: scaledRate("981.666438")!, EUR: scaledRate("0.890861")! };

describe("requestMinimumIn", () => {
  it("rounds the converted minimum up to a whole unit", () => {
    // US$3 = ARS 4,627.50 → 4,628.
    expect(requestMinimumIn(300, "ARS", rates)).toBe(462_800);
    // US$3 = €2.67… → €3.
    expect(requestMinimumIn(300, "EUR", rates)).toBe(300);
  });

  it("handles a currency without minor units", () => {
    // US$3 = CLP 2,945.0 → 2,945 (already whole).
    expect(requestMinimumIn(300, "CLP", rates)).toBe(2945);
  });

  it("keeps dollars as they are and gives nothing without a rate", () => {
    expect(requestMinimumIn(300, "USD", rates)).toBe(300);
    expect(requestMinimumIn(300, "BRL", rates)).toBeNull();
  });

  it("the offer the page proposes always meets the minimum on the server", () => {
    for (const currency of ["ARS", "EUR", "CLP"] as const) {
      const offer = requestMinimumIn(300, currency, rates)!;
      expect(meetsMinimum(convertMinor(offer, currency, "USD", rates)!, 300), currency).toBe(true);
    }
  });
});

describe("meetsMinimum", () => {
  it("accepts the minimum exactly, more, and up to 2 % short; not below", () => {
    expect(meetsMinimum(300, 300)).toBe(true);
    expect(meetsMinimum(500, 300)).toBe(true);
    expect(meetsMinimum(294, 300)).toBe(true);
    expect(meetsMinimum(293, 300)).toBe(false);
    expect(meetsMinimum(100, 300)).toBe(false);
  });

  it("has nothing to check without a minimum", () => {
    expect(meetsMinimum(0, null)).toBe(true);
    expect(meetsMinimum(0, 0)).toBe(true);
  });
});
