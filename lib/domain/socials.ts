// The artist types a social as they know it: "@ana", "ana.guitarra", "instagram.com/ana" or a full
// link. The public profile turns each into a link people can open safely: https only, and on the
// network's own hosts (a "TikTok" link never leads somewhere else). Anything else is not shown.

export const socialKeys = ["instagram", "tiktok", "youtube", "spotify", "facebook", "whatsapp", "website"] as const;
export type SocialKey = (typeof socialKeys)[number];

export type SocialLink = { key: SocialKey; href: string; handle: string | null };

type Network = {
  hosts: RegExp;
  /** A bare name, without "@", turned into the profile's address. */
  handle?: { pattern: RegExp; href: (name: string) => string };
};

const NETWORKS: Record<Exclude<SocialKey, "website" | "whatsapp">, Network> = {
  instagram: { hosts: /^(www\.)?instagram\.com$/, handle: { pattern: /^[a-z0-9._]{1,30}$/i, href: (n) => `https://www.instagram.com/${n}` } },
  tiktok: { hosts: /^(www\.|m\.)?tiktok\.com$/, handle: { pattern: /^[a-z0-9._]{2,24}$/i, href: (n) => `https://www.tiktok.com/@${n}` } },
  youtube: { hosts: /^(www\.|m\.)?youtube\.com$|^youtu\.be$/, handle: { pattern: /^[a-z0-9._-]{3,30}$/i, href: (n) => `https://www.youtube.com/@${n}` } },
  spotify: { hosts: /^open\.spotify\.com$/ },
  facebook: { hosts: /^(www\.|m\.)?(facebook|fb)\.com$/, handle: { pattern: /^[a-z0-9.]{5,50}$/i, href: (n) => `https://www.facebook.com/${n}` } },
};

const WHATSAPP_HOSTS = /^(wa\.me|(api\.|www\.)?whatsapp\.com)$/;

/** A link as typed, with or without the scheme; null when it is not an https address. */
function asUrl(value: string): URL | null {
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$)/i.test(value) ? `https://${value}` : null;
  if (!withScheme) return null;
  try {
    const url = new URL(withScheme);
    return url.protocol === "https:" && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

export function socialLink(key: SocialKey, raw: string): SocialLink | null {
  const value = raw.trim();
  if (!value || value.length > 200) return null;

  if (key === "whatsapp") {
    // A phone number in any common spelling: "+54 9 387 123-4567".
    if (/^\+?[\d\s().-]+$/.test(value)) {
      const digits = value.replace(/\D/g, "");
      return digits.length >= 8 && digits.length <= 15 ? { key, href: `https://wa.me/${digits}`, handle: null } : null;
    }
    const url = asUrl(value);
    return url && WHATSAPP_HOSTS.test(url.hostname) ? { key, href: url.href, handle: null } : null;
  }

  if (key === "website") {
    // Any site, but a named one: no bare IP addresses or odd characters in the host.
    const url = asUrl(value);
    return url && /^([a-z0-9-]+\.)+[a-z]{2,}$/.test(url.hostname) ? { key, href: url.href, handle: null } : null;
  }

  const network = NETWORKS[key];
  // "instagram.com/ana" or a full address is a link; "@ana" or "ana.guitarra" is a name.
  if (value.includes("/") || network.hosts.test(value.toLowerCase())) {
    const url = asUrl(value);
    return url && network.hosts.test(url.hostname) ? { key, href: url.href, handle: null } : null;
  }
  const name = value.startsWith("@") ? value.slice(1) : value;
  return network.handle?.pattern.test(name) ? { key, href: network.handle.href(name), handle: `@${name}` } : null;
}

/** Every social the artist filled in that can be shown, in the order of the form. */
export function socialLinks(socials: Partial<Record<string, string>>): SocialLink[] {
  return socialKeys.flatMap((key) => {
    const value = socials[key];
    const link = typeof value === "string" ? socialLink(key, value) : null;
    return link ? [link] : [];
  });
}
