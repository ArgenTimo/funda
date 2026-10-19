import { describe, expect, it } from "vitest";

import { contactLink } from "./contact";

describe("contactLink", () => {
  it("answers a phone on WhatsApp, an @handle on Instagram, an email by mail", () => {
    expect(contactLink("+54 9 387 555-0101")).toEqual({ kind: "whatsapp", href: "https://wa.me/5493875550101" });
    expect(contactLink("@maria.cumple")).toEqual({ kind: "instagram", href: "https://www.instagram.com/maria.cumple" });
    expect(contactLink("bar@laesquina.com.ar")).toEqual({ kind: "email", href: "mailto:bar@laesquina.com.ar" });
    expect(contactLink("https://wa.me/5493875550101")).toEqual({ kind: "whatsapp", href: "https://wa.me/5493875550101" });
    expect(contactLink("instagram.com/bar.esquina")).toEqual({ kind: "instagram", href: "https://instagram.com/bar.esquina" });
  });

  it("leaves what it cannot read as text", () => {
    expect(contactLink("Juan del bar")).toBeNull();
    expect(contactLink("123")).toBeNull();
    expect(contactLink("javascript:alert(1)")).toBeNull();
    expect(contactLink('a"@b.com')).toBeNull();
    expect(contactLink("juan?bcc=x@evil.com")).toBeNull();
  });
});
