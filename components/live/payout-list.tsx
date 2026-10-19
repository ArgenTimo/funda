"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import type { CurrencyCode } from "@/lib/domain/currency";
import { PAYMENT_LINK_HOSTS, parseLink } from "@/lib/domain/payout-details";
import type { PublicPayoutMethod } from "@/server/services/listener";

function paypalLink(base: string, amount: number, currency: string) {
  // paypal.me/name/3USD fills the amount in (PayPal.me's own format).
  const major = (amount / 100).toFixed(2).replace(/\.00$/, "");
  return currency === "USD" || currency === "EUR" ? `${base.replace(/\/$/, "")}/${major}${currency}` : base;
}

/** Where to send the money: open the payment app, or copy the alias / CBU. Funda never moves it. */
export function PayoutList({ methods, amount, currency }: { methods: PublicPayoutMethod[]; amount: number; currency: CurrencyCode | string }) {
  const t = useTranslations("live.case");
  const [copied, setCopied] = useState<string | null>(null);

  async function copy(method: PublicPayoutMethod) {
    try {
      await navigator.clipboard.writeText(method.value);
      setCopied(method.id);
    } catch {
      setCopied(null);
    }
  }

  return (
    <ul className="space-y-3">
      {methods.map((method) => {
        const name = method.label || t(`types.${method.type}`);
        // Saved links are checked on the way in; a row from before that check is shown as text, never as a link.
        const safe = method.type === "mp_link" || method.type === "paypal" ? parseLink(method.value, PAYMENT_LINK_HOSTS[method.type]) : null;
        const link = safe && method.type === "paypal" ? paypalLink(safe, amount, currency) : safe;
        return (
          <li key={method.id} className="space-y-2 rounded-lg border p-3">
            <p className="text-base font-medium">{name}</p>
            {link ? (
              <a href={link} target="_blank" rel="noopener noreferrer" className="bg-primary text-primary-foreground flex min-h-12 items-center justify-center rounded-md px-4 text-lg font-semibold">
                {t(method.type === "mp_link" ? "openMp" : "openPaypal")}
              </a>
            ) : (
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 text-lg break-all">{method.value}</code>
                {method.type === "alias_cvu" ? (
                  <button type="button" onClick={() => copy(method)} className="border-input min-h-11 rounded-md border px-3 text-base font-medium">
                    {copied === method.id ? t("copied") : t("copy")}
                  </button>
                ) : null}
              </div>
            )}
            {method.holderName ? <p className="text-muted-foreground text-base">{t("holder", { name: method.holderName })}</p> : null}
            {method.throughVenue ? <p className="text-muted-foreground text-base">{t("throughVenue")}</p> : null}
          </li>
        );
      })}
    </ul>
  );
}
