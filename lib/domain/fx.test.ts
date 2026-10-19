import { describe, expect, it } from "vitest";

import { convertMinor, formatApprox, presetIn, scaledRate, type Rates } from "./fx";

const rates: Rates = { ARS: scaledRate("1542.5")!, CLP: scaledRate("981.666438")!, EUR: scaledRate("0.890861")! };

describe("scaledRate", () => {
  it("keeps eight decimals exactly", () => {
    expect(scaledRate("1542.5")).toBe(154_250_000_000n);
    expect(scaledRate("0.890861")).toBe(89_086_100n);
    expect(scaledRate(1514.5655)).toBe(151_456_550_000n);
  });

  it("refuses zero, negatives and junk", () => {
    expect(scaledRate("0")).toBeNull();
    expect(scaledRate("-3")).toBeNull();
    expect(scaledRate("abc")).toBeNull();
  });
});

describe("formatApprox", () => {
  it("rounds to whole units in the regional format", () => {
    expect(formatApprox(462_750, "ARS", "es")).toMatch(/^\$\s?4\.628$/);
    expect(formatApprox(462_750, "ARS", "en")).toMatch(/4,628/);
  });
});

describe("convertMinor", () => {
  it("converts a USD preset into pesos at the MEP rate", () => {
    // US$3 at 1542.50 ARS = ARS 4,627.50.
    expect(convertMinor(300, "USD", "ARS", rates)).toBe(462_750);
  });

  it("goes back from pesos to dollars, rounding once", () => {
    // ARS 1,000 / 1542.5 = US$0.6483… → 65 cents.
    expect(convertMinor(100_000, "ARS", "USD", rates)).toBe(65);
  });

  it("crosses two non-dollar currencies through USD", () => {
    // ARS 10,000 → USD 6.4830 → CLP 6,364.17 → 6,364 (no minor units in CLP).
    expect(convertMinor(1_000_000, "ARS", "CLP", rates)).toBe(6364);
  });

  it("handles the boundaries: zero, one minor unit, the same currency", () => {
    expect(convertMinor(0, "USD", "ARS", rates)).toBe(0);
    expect(convertMinor(1, "USD", "ARS", rates)).toBe(1543); // US$0.01 × 1542.5 = ARS 15.425
    expect(convertMinor(1, "ARS", "USD", rates)).toBe(0);
    expect(convertMinor(1234, "ARS", "ARS", rates)).toBe(1234);
  });

  it("rounds half away from zero", () => {
    // US$0.01 × 1542.5 = 1542.5 centavos → 1543; US$0.02 → 3085 exactly; US$0.01 × 0.890861 → 1 cent.
    expect(convertMinor(1, "USD", "ARS", rates)).toBe(1543);
    expect(convertMinor(2, "USD", "ARS", rates)).toBe(3085);
    expect(convertMinor(1, "USD", "EUR", rates)).toBe(1);
  });

  it("gives nothing rather than a wrong number when a rate is missing", () => {
    expect(convertMinor(300, "USD", "BRL", rates)).toBeNull();
    expect(convertMinor(-1, "USD", "ARS", rates)).toBeNull();
  });
});

describe("presetIn", () => {
  it("rounds pesos to whole hundreds", () => {
    expect([100, 300, 500].map((usd) => presetIn(usd, "ARS", rates))).toEqual([150_000, 460_000, 770_000]);
  });

  it("rounds other currencies to whole units, keeping the three presets apart", () => {
    expect([100, 300, 500].map((usd) => presetIn(usd, "EUR", rates))).toEqual([100, 300, 400]);
    expect([100, 300, 500].map((usd) => presetIn(usd, "CLP", rates))).toEqual([982, 2945, 4908]);
  });

  it("leaves dollars alone and gives nothing without a rate", () => {
    expect(presetIn(300, "USD", rates)).toBe(300);
    expect(presetIn(300, "BRL", rates)).toBeNull();
  });
});
