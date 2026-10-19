import { describe, expect, it } from "vitest";

import { isValidAlias, isValidCbu, PAYMENT_LINK_HOSTS, parseAccountDetails, parseLink } from "./payout-details";

// A published example CBU; its two check digits are 9 (position 8) and 1 (position 22).
const CBU = "2850590940090418135201";

describe("isValidCbu", () => {
  it("accepts a CBU whose two check digits match", () => {
    expect(isValidCbu(CBU)).toBe(true);
  });

  it("rejects a changed digit in either block", () => {
    expect(isValidCbu(`3${CBU.slice(1)}`)).toBe(false);
    expect(isValidCbu(`${CBU.slice(0, 15)}9${CBU.slice(16)}`)).toBe(false);
  });

  it("rejects anything that is not 22 digits", () => {
    expect(isValidCbu(CBU.slice(1))).toBe(false);
    expect(isValidCbu(`${CBU}0`)).toBe(false);
    expect(isValidCbu(`${CBU.slice(0, 21)}x`)).toBe(false);
  });
});

describe("isValidAlias", () => {
  it("accepts 6 to 20 letters, digits, dots and hyphens", () => {
    expect(isValidAlias("tsima.guitarra")).toBe(true);
    expect(isValidAlias("abc-12")).toBe(true);
  });

  it("rejects short, long and spaced aliases", () => {
    expect(isValidAlias("abc")).toBe(false);
    expect(isValidAlias("a".repeat(21))).toBe(false);
    expect(isValidAlias("mi alias")).toBe(false);
  });
});

describe("parseAccountDetails", () => {
  it("strips spaces and hyphens from a pasted CBU", () => {
    expect(parseAccountDetails(" 2850590 9 40090418135201 ")).toEqual({ ok: true, value: CBU });
    expect(parseAccountDetails("28505909-40090418135201")).toEqual({ ok: true, value: CBU });
  });

  it("names the problem: a bad number or a bad alias", () => {
    expect(parseAccountDetails("2850590940090418135202")).toEqual({ ok: false, reason: "cbu" });
    expect(parseAccountDetails("no")).toEqual({ ok: false, reason: "alias" });
  });

  it("lower-cases an alias, which banks match without case", () => {
    expect(parseAccountDetails("Tsima.Guitarra")).toEqual({ ok: true, value: "tsima.guitarra" });
  });
});

describe("parseLink", () => {
  it("adds https:// to a link pasted without it", () => {
    expect(parseLink("link.mercadopago.com.ar/tsima")).toBe("https://link.mercadopago.com.ar/tsima");
    expect(parseLink(" paypal.me/tsima ")).toBe("https://paypal.me/tsima");
  });

  it("keeps an https link", () => {
    expect(parseLink("https://mpago.la/2xYz")).toBe("https://mpago.la/2xYz");
  });

  it("keeps a payment link on its own service", () => {
    expect(parseLink("link.mercadopago.com.ar/tsima", PAYMENT_LINK_HOSTS.mp_link)).toBe("https://link.mercadopago.com.ar/tsima");
    expect(parseLink("mpago.la/2xYz", PAYMENT_LINK_HOSTS.mp_link)).toBe("https://mpago.la/2xYz");
    expect(parseLink("paypal.me/tsima", PAYMENT_LINK_HOSTS.paypal)).toBe("https://paypal.me/tsima");
    // An alias typed under "Mercado Pago link" would become a link to nowhere.
    expect(parseLink("juan.musico.mp", PAYMENT_LINK_HOSTS.mp_link)).toBeNull();
    expect(parseLink("https://evil.example/mercadopago.com", PAYMENT_LINK_HOSTS.mp_link)).toBeNull();
    expect(parseLink("https://mercadopago.com.evil.example/x", PAYMENT_LINK_HOSTS.mp_link)).toBeNull();
    expect(parseLink("paypal.me.example/x", PAYMENT_LINK_HOSTS.paypal)).toBeNull();
  });

  it("refuses other schemes and things that are not links", () => {
    expect(parseLink("http://mpago.la/2xYz")).toBeNull();
    expect(parseLink("javascript:alert(1)")).toBeNull();
    expect(parseLink("my alias")).toBeNull();
    expect(parseLink("tsima")).toBeNull();
  });
});
