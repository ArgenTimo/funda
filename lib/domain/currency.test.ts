import { describe, expect, it } from "vitest";

import { formatMoney, isCurrency, MAX_MAJOR_AMOUNT, minorDigits, parseAmount, toInputValue } from "./currency";

describe("minor digits", () => {
  it("follows ISO 4217, not an assumed two", () => {
    expect(minorDigits("USD")).toBe(2);
    expect(minorDigits("ARS")).toBe(2);
    expect(minorDigits("CLP")).toBe(0);
    expect(minorDigits("JPY")).toBe(0);
    expect(isCurrency("XYZ")).toBe(false);
    expect(isCurrency("toString")).toBe(false);
  });
});

describe("parseAmount", () => {
  it.each([
    ["0", "USD", 0],
    ["3", "USD", 300],
    ["3.5", "USD", 350],
    ["3.50", "USD", 350],
    ["3,50", "USD", 350],
    ["0.01", "USD", 1],
    [" 12 ", "USD", 1200],
    ["1.500", "ARS", 150000],
    ["1,500", "ARS", 150000],
    ["1.234,56", "ARS", 123456],
    ["1,234.56", "USD", 123456],
    ["1 234,56", "ARS", 123456],
    ["5000", "CLP", 5000],
    ["5.000", "CLP", 5000],
    // Three digits after a lone separator are grouping, as in Argentina.
    ["3.505", "USD", 350500],
    ["1.234.567", "ARS", 123456700],
  ] as const)("%s %s → %i", (input, currency, expected) => {
    expect(parseAmount(input, currency)).toBe(expected);
  });

  it.each([
    ["", "USD"],
    ["-3", "USD"],
    ["3,5,0", "USD"],
    ["1.23.456", "ARS"],
    ["1.234.56,7", "ARS"],
    ["1,2", "CLP"],
    ["abc", "USD"],
    ["3e2", "USD"],
    ["3.5", "CLP"],
    [".5", "USD"],
    [String(MAX_MAJOR_AMOUNT + 1), "USD"],
  ] as const)("rejects %j in %s", (input, currency) => {
    expect(parseAmount(input, currency)).toBeNull();
  });
});

describe("toInputValue", () => {
  it("round-trips through parseAmount", () => {
    for (const minor of [0, 1, 99, 100, 350, 123456]) expect(parseAmount(toInputValue(minor, "USD"), "USD")).toBe(minor);
    expect(toInputValue(5000, "CLP")).toBe("5000");
  });
});

describe("formatMoney", () => {
  it("lets the locale choose symbol and separators", () => {
    expect(formatMoney(123456, "ARS", "es-AR")).toMatch(/1\.234,56/);
    expect(formatMoney(350, "USD", "en-US")).toBe("$3.50");
    expect(formatMoney(5000, "CLP", "es-CL")).toMatch(/5\.000/);
    expect(formatMoney(5000, "CLP", "es-CL")).not.toMatch(/,00/);
  });
});
