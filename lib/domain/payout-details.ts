// Payout details an artist pastes in (docs/05). A typo here sends a listener's money nowhere, so the
// Argentine account formats are checked the way the banks check them.

/** CBU and CVU: 22 digits in two blocks, each ending with a check digit (BCRA). */
export function isValidCbu(digits: string): boolean {
  if (!/^\d{22}$/.test(digits)) return false;
  const check = (block: string, weights: number[]) => {
    const sum = weights.reduce((acc, weight, i) => acc + weight * Number(block[i]), 0);
    return (10 - (sum % 10)) % 10 === Number(block[weights.length]);
  };
  return check(digits.slice(0, 8), [7, 1, 3, 9, 7, 1, 3]) && check(digits.slice(8), [3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3]);
}

/** An alias: 6 to 20 letters, digits, dots or hyphens. */
export function isValidAlias(value: string): boolean {
  return /^[a-z0-9.-]{6,20}$/i.test(value);
}

export type AccountDetails = { ok: true; value: string } | { ok: false; reason: "cbu" | "alias" };

/** Normalises an alias or a CBU/CVU as typed or pasted ("0000 0031 …", "Mi.Alias "). */
export function parseAccountDetails(input: string): AccountDetails {
  const trimmed = input.trim();
  const digits = trimmed.replace(/[\s-]/g, "");
  if (/^\d+$/.test(digits)) return isValidCbu(digits) ? { ok: true, value: digits } : { ok: false, reason: "cbu" };
  return isValidAlias(trimmed) ? { ok: true, value: trimmed.toLowerCase() } : { ok: false, reason: "alias" };
}

/** Hosts a payment link of each kind may point at; an alias typed as a link must not slip through. */
export const PAYMENT_LINK_HOSTS = {
  mp_link: /^(?:[a-z0-9-]+\.)*(?:mercadopago\.com(?:\.[a-z]{2})?|mpago\.(?:la|li))$/i,
  paypal: /^(?:www\.)?paypal\.(?:me|com)$/i,
} as const;

/** A link as pasted, with or without the scheme; only https links (to `host`, if given) come back. */
export function parseLink(input: string, host?: RegExp): string | null {
  const trimmed = input.trim();
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (!/^https:\/\/[^\s/]+\.[^\s/]+(\/[^\s]*)?$/i.test(withScheme)) return null;
  if (host) {
    let hostname: string;
    try {
      hostname = new URL(withScheme).hostname;
    } catch {
      return null;
    }
    if (!host.test(hostname)) return null;
  }
  return withScheme;
}
