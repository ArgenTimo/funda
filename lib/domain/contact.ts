import { socialLink } from "./socials";

// A stranger's contact as they typed it in a booking or event request: a phone, an @handle, an email.
// The inbox offers one tap to answer it; anything it cannot read stays plain text to copy.

export type ContactLink = { kind: "whatsapp" | "instagram" | "email"; href: string };

// The plain address only: no "?", "&" or "#" that would turn mailto: into another recipient or a bcc.
const EMAIL = /^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

export function contactLink(raw: string): ContactLink | null {
  const value = raw.trim();
  if (EMAIL.test(value)) return { kind: "email", href: `mailto:${value}` };
  if (/^\+?[\d\s().-]+$/.test(value)) {
    const link = socialLink("whatsapp", value);
    return link ? { kind: "whatsapp", href: link.href } : null;
  }
  // "@ana" is most often Instagram in Salta; a bare word is not guessed at.
  if (value.startsWith("@")) {
    const link = socialLink("instagram", value);
    return link ? { kind: "instagram", href: link.href } : null;
  }
  // A pasted link: a wa.me or an Instagram address.
  const whatsapp = socialLink("whatsapp", value);
  if (whatsapp) return { kind: "whatsapp", href: whatsapp.href };
  const instagram = value.includes("/") ? socialLink("instagram", value) : null;
  return instagram ? { kind: "instagram", href: instagram.href } : null;
}
