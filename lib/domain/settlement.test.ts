import { describe, expect, it } from "vitest";

import { settlementTotals } from "./settlement";

describe("settlementTotals", () => {
  it("adds confirmed amounts to the cent, one total per currency", () => {
    const entries = [
      { amountLocal: 360_050, localCurrency: "ARS" },
      { amountLocal: 1, localCurrency: "ARS" },
      { amountLocal: 99_999, localCurrency: "ARS" },
      { amountLocal: 500, localCurrency: "USD" },
      { amountLocal: 1, localCurrency: "USD" },
    ];
    expect(settlementTotals(entries)).toEqual([
      { currency: "ARS", total: 460_050 },
      { currency: "USD", total: 501 },
    ]);
  });

  it("sums many small amounts without drifting", () => {
    // 0.10 one thousand times is exactly 100.00, which floats get wrong.
    const entries = Array.from({ length: 1000 }, () => ({ amountLocal: 10, localCurrency: "ARS" }));
    expect(settlementTotals(entries)).toEqual([{ currency: "ARS", total: 10_000 }]);
  });

  it("opens no ledger for messages without money, nor for nothing", () => {
    expect(settlementTotals([{ amountLocal: 0, localCurrency: "USD" }])).toEqual([]);
    expect(settlementTotals([])).toEqual([]);
  });

  it("refuses what is not an amount in minor units", () => {
    expect(() => settlementTotals([{ amountLocal: 1.5, localCurrency: "ARS" }])).toThrow(RangeError);
    expect(() => settlementTotals([{ amountLocal: -1, localCurrency: "ARS" }])).toThrow(RangeError);
    expect(() => settlementTotals([{ amountLocal: Number.MAX_SAFE_INTEGER, localCurrency: "ARS" }, { amountLocal: 1, localCurrency: "ARS" }])).toThrow(RangeError);
  });
});
