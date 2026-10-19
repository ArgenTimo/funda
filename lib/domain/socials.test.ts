import { describe, expect, it } from "vitest";

import { socialLink, socialLinks } from "./socials";

describe("socialLink", () => {
  it("turns a name, with or without @, into the network's address", () => {
    expect(socialLink("instagram", "@ana.guitarra")).toEqual({ key: "instagram", href: "https://www.instagram.com/ana.guitarra", handle: "@ana.guitarra" });
    expect(socialLink("instagram", "ana_guitarra")?.href).toBe("https://www.instagram.com/ana_guitarra");
    expect(socialLink("tiktok", "@ana")?.href).toBe("https://www.tiktok.com/@ana");
    expect(socialLink("youtube", "AnaEnVivo")?.href).toBe("https://www.youtube.com/@AnaEnVivo");
    expect(socialLink("facebook", "ana.musica")?.href).toBe("https://www.facebook.com/ana.musica");
  });

  it("keeps a link on the network's own hosts, adding https when it was left out", () => {
    expect(socialLink("instagram", "instagram.com/ana")).toEqual({ key: "instagram", href: "https://instagram.com/ana", handle: null });
    expect(socialLink("youtube", "https://youtu.be/abc123")?.href).toBe("https://youtu.be/abc123");
    expect(socialLink("spotify", "https://open.spotify.com/artist/42")?.href).toBe("https://open.spotify.com/artist/42");
    expect(socialLink("website", "anaguitarra.com.ar")?.href).toBe("https://anaguitarra.com.ar/");
  });

  it("refuses links elsewhere, other schemes and plain http", () => {
    expect(socialLink("instagram", "https://evil.example/instagram.com")).toBeNull();
    expect(socialLink("tiktok", "https://instagram.com/ana")).toBeNull();
    expect(socialLink("instagram", "javascript:alert(1)")).toBeNull();
    expect(socialLink("website", "javascript://anaguitarra.com/%0aalert(1)")).toBeNull();
    expect(socialLink("website", "http://anaguitarra.com")).toBeNull();
    expect(socialLink("website", "https://user:pass@anaguitarra.com")).toBeNull();
    expect(socialLink("spotify", "ana")).toBeNull();
    expect(socialLink("website", "https://127.0.0.1/")).toBeNull();
    expect(socialLink("website", 'https://ana.ar"onmouseover=x')).toBeNull();
    expect(socialLink("instagram", "ana guitarra")).toBeNull();
  });

  it("makes a wa.me link from a phone number in any common spelling", () => {
    expect(socialLink("whatsapp", "+54 9 387 123-4567")?.href).toBe("https://wa.me/5493871234567");
    expect(socialLink("whatsapp", "https://wa.me/5493871234567")?.href).toBe("https://wa.me/5493871234567");
    expect(socialLink("whatsapp", "1234")).toBeNull();
    expect(socialLink("whatsapp", "https://evil.example/wa.me")).toBeNull();
  });
});

describe("socialLinks", () => {
  it("keeps the form's order and drops what cannot be shown", () => {
    const links = socialLinks({ website: "https://ana.ar", instagram: "@ana", tiktok: "not a name!", unknown: "x" });
    expect(links.map((l) => l.key)).toEqual(["instagram", "website"]);
  });
});
