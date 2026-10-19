"use client";

import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { formatMoney, isCurrency, parseAmount, type CurrencyCode } from "@/lib/domain/currency";
import { convertMinor, formatApprox, type Rates } from "@/lib/domain/fx";
import type { PublicPayoutMethod } from "@/server/services/listener";
import { turnstileToken, warmTurnstile } from "./turnstile";

/** Presets in USD minor units (docs/05): $1, $3, $5. */
const PRESETS_USD = [100, 300, 500];

type Step = { kind: "choose" } | { kind: "pay"; amount: number; currency: CurrencyCode } | { kind: "thanks" };

function paypalLink(base: string, amount: number, currency: CurrencyCode) {
  // paypal.me/name/3USD fills the amount in (PayPal.me's own format).
  const major = (amount / 100).toFixed(2).replace(/\.00$/, "");
  return currency === "USD" || currency === "EUR" ? `${base.replace(/\/$/, "")}/${major}${currency}` : base;
}

/**
 * The virtual case (docs/01, docs/05): a preset, the payout details, "I sent it" — three taps and no
 * typing. Funda never touches the money: the listener pays in their own app.
 */
export function TipCase({
  artistSlug,
  performanceId,
  methods,
  rates: rateStrings,
  locale,
  siteKey,
}: {
  artistSlug: string;
  performanceId: string | null;
  methods: PublicPayoutMethod[];
  rates: Partial<Record<CurrencyCode, string>>;
  locale: string;
  siteKey: string;
}) {
  const t = useTranslations("live.case");
  const rates = useMemo<Rates>(() => Object.fromEntries(Object.entries(rateStrings).map(([c, r]) => [c, BigInt(r!)])) as Rates, [rateStrings]);
  const local = (methods.find((m) => isCurrency(m.currency))?.currency ?? "USD") as CurrencyCode;
  const choices = [...new Set<CurrencyCode>(["USD", local])];
  const [currency, setCurrency] = useState<CurrencyCode>("USD");
  const [step, setStep] = useState<Step>({ kind: "choose" });
  const [custom, setCustom] = useState("");
  const [comment, setComment] = useState("");
  const [contact, setContact] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const presets = PRESETS_USD.map((usd) => (currency === "USD" ? usd : convertMinor(usd, "USD", currency, rates))).filter((v): v is number => v !== null);
  // A preset in pesos rounds to whole hundreds, the way people tip.
  const shown = currency === "USD" ? presets : presets.map((v) => Math.max(10_000, Math.round(v / 10_000) * 10_000));
  const approx = (amount: number, from: CurrencyCode) => {
    if (from === local) return null;
    const value = convertMinor(amount, from, local, rates);
    return value === null ? null : t("approx", { amount: formatApprox(value, local, locale) });
  };

  async function sent() {
    if (step.kind !== "pay") return;
    setSending(true);
    setError(null);
    try {
      const token = await turnstileToken(siteKey);
      const response = await fetch("/api/tip", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          artistSlug,
          ...(performanceId ? { performanceId } : {}),
          amount: step.amount,
          currency: step.currency,
          ...(comment.trim() ? { comment: comment.trim() } : {}),
          ...(contact.trim() ? { contact: contact.trim() } : {}),
          turnstileToken: token,
        }),
      });
      if (response.ok) {
        setStep({ kind: "thanks" });
      } else {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        setError(t.has(`errors.${body.error}`) ? t(`errors.${body.error}`) : t("errors.generic"));
      }
    } catch {
      setError(t("errors.offline"));
    } finally {
      setSending(false);
    }
  }

  async function copy(method: PublicPayoutMethod) {
    try {
      await navigator.clipboard.writeText(method.value);
      setCopied(method.id);
    } catch {
      setCopied(null);
    }
  }

  if (step.kind === "thanks") {
    return (
      <section className="bg-secondary space-y-3 rounded-xl p-5" aria-live="polite">
        <h2 className="text-2xl font-semibold">{t("thanks")}</h2>
        <p className="text-base">{t("thanksHint")}</p>
        <button type="button" className="min-h-11 text-base underline" onClick={() => setStep({ kind: "choose" })}>
          {t("again")}
        </button>
      </section>
    );
  }

  if (step.kind === "pay") {
    const inLocal = step.currency === local ? step.amount : convertMinor(step.amount, step.currency, local, rates);
    return (
      <section className="space-y-4 rounded-xl border-2 p-4" aria-live="polite">
        <h2 className="text-xl font-semibold">{step.amount > 0 ? t("payTitle", { amount: formatMoney(step.amount, step.currency, locale) }) : t("messageTitle")}</h2>
        {step.amount > 0 && inLocal !== null && step.currency !== local ? <p className="text-base">{t("sendAbout", { amount: formatApprox(inLocal, local, locale) })}</p> : null}
        {step.amount > 0 ? (
        <ul className="space-y-3">
          {methods.map((method) => {
            const name = method.label || t(`types.${method.type}`);
            const link = method.type === "paypal" ? paypalLink(method.value, step.amount, step.currency) : method.value;
            return (
              <li key={method.id} className="space-y-2 rounded-lg border p-3">
                <p className="text-base font-medium">{name}</p>
                {method.type === "mp_link" || method.type === "paypal" ? (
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
                {method.holderName ? <p className="text-muted-foreground text-sm">{t("holder", { name: method.holderName })}</p> : null}
              </li>
            );
          })}
        </ul>
        ) : null}
        {error ? (
          <p role="alert" className="border-destructive text-destructive rounded-md border px-3 py-2 text-base">
            {error}
          </p>
        ) : null}
        <button type="button" disabled={sending} onClick={sent} className="bg-primary text-primary-foreground min-h-14 w-full rounded-lg text-lg font-semibold disabled:opacity-60">
          {sending ? t("sending") : step.amount > 0 ? t("sent") : t("sendMessage")}
        </button>
        <button type="button" className="text-muted-foreground min-h-11 w-full text-base underline" onClick={() => setStep({ kind: "choose" })}>
          {t("back")}
        </button>
      </section>
    );
  }

  const customMinor = custom.trim() ? parseAmount(custom, currency) : null;
  return (
    <section className="space-y-4 rounded-xl border-2 p-4" onPointerDown={warmTurnstile}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">{t("title")}</h2>
        {choices.length > 1 ? (
          <div className="flex rounded-md border" role="group" aria-label={t("currency")}>
            {choices.map((code) => (
              <button
                key={code}
                type="button"
                aria-pressed={currency === code}
                onClick={() => setCurrency(code)}
                className={`min-h-11 min-w-14 px-2 text-sm font-medium ${currency === code ? "bg-primary text-primary-foreground" : ""}`}
              >
                {code}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {shown.map((amount) => (
          <button
            key={amount}
            type="button"
            onClick={() => setStep({ kind: "pay", amount, currency })}
            className="bg-primary text-primary-foreground flex min-h-16 flex-col items-center justify-center rounded-lg px-1 text-xl font-semibold"
          >
            {formatMoney(amount, currency, locale)}
            {approx(amount, currency) ? <span className="text-xs font-normal opacity-80">{approx(amount, currency)}</span> : null}
          </button>
        ))}
      </div>
      <details className="rounded-lg border px-3">
        <summary className="min-h-11 cursor-pointer py-2.5 text-base">{t("more")}</summary>
        <div className="space-y-3 pb-3">
          <label className="block space-y-1">
            <span className="text-base font-medium">{t("otherAmount", { currency })}</span>
            <input value={custom} onChange={(e) => setCustom(e.target.value)} inputMode="decimal" className="border-input bg-background h-11 w-full rounded-md border px-3 text-base" />
          </label>
          <label className="block space-y-1">
            <span className="text-base font-medium">{t("comment")}</span>
            <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={300} rows={2} className="border-input bg-background w-full rounded-md border px-3 py-2 text-base" />
          </label>
          <label className="block space-y-1">
            <span className="text-base font-medium">{t("contact")}</span>
            <input value={contact} onChange={(e) => setContact(e.target.value)} maxLength={120} className="border-input bg-background h-11 w-full rounded-md border px-3 text-base" />
            <span className="text-muted-foreground block text-sm">{t("contactHint")}</span>
          </label>
          <button
            type="button"
            disabled={customMinor === null && !comment.trim()}
            onClick={() => setStep({ kind: "pay", amount: customMinor ?? 0, currency })}
            className="border-input min-h-11 w-full rounded-md border text-base font-medium disabled:opacity-50"
          >
            {customMinor ? t("continueWith", { amount: formatMoney(customMinor, currency, locale) }) : t("sendMessage")}
          </button>
        </div>
      </details>
    </section>
  );
}
