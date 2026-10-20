"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";

import { formatMoney, isCurrency, minorDigits, parseAmount, type CurrencyCode } from "@/lib/domain/currency";
import { convertMinor, formatApprox, MAX_TIP_USD, presetIn, type Rates } from "@/lib/domain/fx";
import type { PublicPayoutMethod } from "@/server/services/listener";
import { PayoutList } from "./payout-list";
import { turnstileToken, warmTurnstile } from "./turnstile";

/** Presets in USD minor units (docs/05): $1, $3, $5. */
const PRESETS_USD = [100, 300, 500];

type Step = { kind: "choose" } | { kind: "pay"; amount: number; currency: CurrencyCode } | { kind: "thanks"; message: boolean };

/**
 * The chosen amount lives in the address ("#tip=300-USD"). A preset is a plain link, so a tap made
 * while the page is still loading is not lost, and the payment screen survives a reload, a trip to
 * the bank app and the end of the show.
 */
const HASH = /^#tip=(\d{1,12})-([A-Z]{3})$/;

function stepFromHash(allowed: readonly CurrencyCode[], rates: Rates): Step | null {
  const match = HASH.exec(window.location.hash);
  if (!match || !isCurrency(match[2]!) || !allowed.includes(match[2])) return null;
  const amount = Number(match[1]);
  // A shared or edited link must not put an absurd amount next to the artist's real details.
  const usd = convertMinor(amount, match[2], "USD", rates);
  if (amount <= 0 || usd === null || usd > MAX_TIP_USD) return null;
  return { kind: "pay", amount, currency: match[2] };
}

const hashOf = (amount: number, currency: string) => `#tip=${amount}-${currency}`;

function setHash(hash: string) {
  window.history.replaceState(null, "", hash ? hash : window.location.pathname + window.location.search);
}

/**
 * The virtual case (docs/01, docs/05): a preset, the payout details, "I sent it" — three taps and no
 * typing. Funda never touches the money: the listener pays in their own app. `target` is the artist,
 * or the venue on its own tip page (docs/05 "Venue's own tips"), whose texts name the venue instead.
 */
export function TipCase({
  target,
  methods,
  rates: rateStrings,
  locale,
  siteKey,
}: {
  target: { artistSlug: string } | { venueSlug: string };
  methods: PublicPayoutMethod[];
  rates: Partial<Record<CurrencyCode, string>>;
  locale: string;
  siteKey: string;
}) {
  const t = useTranslations("live.case");
  const forVenue = "venueSlug" in target;
  // The few lines that say who reads the message and confirms the money.
  const say = (key: string) => (forVenue && t.has(`forVenue.${key}`) ? t(`forVenue.${key}`) : t(key));
  const rates = useMemo<Rates>(() => Object.fromEntries(Object.entries(rateStrings).map(([c, r]) => [c, BigInt(r!)])) as Rates, [rateStrings]);
  const local = (methods.find((m) => isCurrency(m.currency))?.currency ?? "USD") as CurrencyCode;
  const choices = [...new Set<CurrencyCode>(["USD", local])];
  // An artist's audience includes travellers: dollars first (docs/05). A guest tipping a venue's staff
  // thinks in the venue's own currency (docs/08).
  const [currency, setCurrency] = useState<CurrencyCode>(forVenue ? local : "USD");
  const [step, setStep] = useState<Step>({ kind: "choose" });
  const [custom, setCustom] = useState("");
  const [comment, setComment] = useState("");
  const [contact, setContact] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [copiedAmount, setCopiedAmount] = useState(false);

  // A tap before the page was ready, or a reload on the payment screen, left the amount in the address.
  useEffect(() => {
    const restore = () => {
      const fromHash = stepFromHash(choices, rates);
      if (fromHash) setStep(fromHash);
    };
    restore();
    window.addEventListener("hashchange", restore);
    return () => window.removeEventListener("hashchange", restore);
    // Read once on mount and on every hash change; the allowed currencies do not change on a page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const go = (next: Step) => {
    setError(null);
    setStep(next);
    setHash(next.kind === "pay" ? hashOf(next.amount, next.currency) : "");
  };

  const shown = [...new Set(PRESETS_USD.map((usd) => presetIn(usd, currency, rates)).filter((v): v is number => v !== null))];
  const inLocal = (amount: number, from: CurrencyCode) => (from === local ? amount : convertMinor(amount, from, local, rates));
  const usdOf = (amount: number, from: CurrencyCode) => convertMinor(amount, from, "USD", rates);

  async function send(amount: number, from: CurrencyCode) {
    setSending(true);
    setError(null);
    try {
      const token = await turnstileToken(siteKey);
      const response = await fetch("/api/tip", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...target,
          amount,
          currency: from,
          ...(comment.trim() ? { comment: comment.trim() } : {}),
          ...(contact.trim() ? { contact: contact.trim() } : {}),
          turnstileToken: token,
        }),
      });
      if (response.ok) {
        go({ kind: "thanks", message: amount === 0 });
      } else {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        setError(t.has(`errors.${body.error}`) ? say(`errors.${body.error}`) : t("errors.generic"));
      }
    } catch {
      setError(t("errors.offline"));
    } finally {
      setSending(false);
    }
  }

  async function copyAmount(minor: number) {
    try {
      const major = minor / 10 ** minorDigits(local);
      await navigator.clipboard.writeText(String(Math.round(major)));
      setCopiedAmount(true);
    } catch {
      setCopiedAmount(false);
    }
  }

  const errorBox = error ? (
    <p role="alert" className="border-destructive text-destructive rounded-md border px-3 py-2 text-base">
      {error}
    </p>
  ) : null;

  if (step.kind === "thanks") {
    return (
      <section className="bg-secondary space-y-3 rounded-xl p-5" aria-live="polite">
        <h2 className="text-2xl font-semibold">{t("thanks")}</h2>
        <p className="text-base">{step.message ? say("messageHint") : say("thanksHint")}</p>
        <button type="button" className="min-h-11 text-base underline" onClick={() => go({ kind: "choose" })}>
          {step.message ? t("leaveTip") : t("again")}
        </button>
      </section>
    );
  }

  if (step.kind === "pay") {
    const target = inLocal(step.amount, step.currency);
    const converted = step.currency !== local && target !== null;
    return (
      <section className="space-y-4 rounded-xl border-2 p-4" aria-live="polite">
        {/* The number to type in the bank app is the big one: in the account's own currency. */}
        <h2 className="text-2xl font-semibold">
          {converted
            ? t(local === "ARS" ? "payTitlePesos" : "payTitle", { amount: formatApprox(target, local, locale) })
            : t("payTitle", { amount: formatMoney(step.amount, step.currency, locale) })}
        </h2>
        {converted ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-muted-foreground flex-1 text-base">{t("converted", { amount: formatMoney(step.amount, step.currency, locale) })}</p>
            <button type="button" onClick={() => copyAmount(target)} className="border-input min-h-11 rounded-md border px-3 text-base font-medium">
              {copiedAmount ? t("copied") : t("copyAmount")}
            </button>
          </div>
        ) : null}
        <PayoutList methods={methods} amount={step.amount} currency={step.currency} />
        {errorBox}
        <button type="button" disabled={sending} onClick={() => send(step.amount, step.currency)} className="bg-primary text-primary-foreground min-h-14 w-full rounded-lg text-lg font-semibold disabled:opacity-60">
          {sending ? t("sending") : t("sent")}
        </button>
        <button type="button" className="text-muted-foreground min-h-11 w-full text-base underline" onClick={() => go({ kind: "choose" })}>
          {t("back")}
        </button>
      </section>
    );
  }

  const customMinor = custom.trim() ? parseAmount(custom, currency) : null;
  const customUsd = customMinor ? usdOf(customMinor, currency) : null;
  const tooMuch = customUsd !== null && customUsd > MAX_TIP_USD;
  const customLocal = customMinor && currency !== local ? inLocal(customMinor, currency) : null;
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
                className={`min-h-11 min-w-14 px-2 text-base font-medium ${currency === code ? "bg-primary text-primary-foreground" : ""}`}
              >
                {code}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {shown.map((amount) => {
          const approx = currency !== local ? inLocal(amount, currency) : null;
          return (
            <a
              key={`${currency}-${amount}`}
              href={hashOf(amount, currency)}
              onClick={(event) => {
                event.preventDefault();
                go({ kind: "pay", amount, currency });
              }}
              className="border-primary bg-background flex min-h-16 flex-col items-center justify-center rounded-lg border-2 px-1 text-xl font-semibold"
            >
              {formatMoney(amount, currency, locale)}
              {approx !== null ? <span className="text-base font-normal">{t("approx", { amount: formatApprox(approx, local, locale) })}</span> : null}
            </a>
          );
        })}
      </div>
      <details className="rounded-lg border px-3">
        <summary className="min-h-11 cursor-pointer py-2.5 text-base">{t("more")}</summary>
        <div className="space-y-3 pb-3">
          <label className="block space-y-1">
            <span className="text-base font-medium">{t("otherAmount", { currency })}</span>
            <input value={custom} onChange={(e) => setCustom(e.target.value)} inputMode="decimal" className="border-input bg-background h-11 w-full rounded-md border px-3 text-base" />
            {customLocal !== null ? <span className="text-muted-foreground block text-base">{t("approx", { amount: formatApprox(customLocal, local, locale) })}</span> : null}
            {tooMuch ? <span className="text-destructive block text-base">{t("errors.too_much")}</span> : null}
          </label>
          <label className="block space-y-1">
            <span className="text-base font-medium">{t("comment")}</span>
            <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={300} rows={2} className="border-input bg-background w-full rounded-md border px-3 py-2 text-base" />
          </label>
          <label className="block space-y-1">
            <span className="text-base font-medium">{t("contact")}</span>
            <input value={contact} onChange={(e) => setContact(e.target.value)} maxLength={120} className="border-input bg-background h-11 w-full rounded-md border px-3 text-base" />
            <span className="text-muted-foreground block text-base">{say("contactHint")}</span>
          </label>
          {errorBox}
          {customMinor ? (
            <button type="button" disabled={tooMuch} onClick={() => go({ kind: "pay", amount: customMinor, currency })} className="bg-primary text-primary-foreground min-h-12 w-full rounded-lg text-lg font-semibold disabled:opacity-50">
              {t("continueWith", { amount: formatMoney(customMinor, currency, locale) })}
            </button>
          ) : (
            // A message without money needs no payment screen: it goes straight to the receiver.
            <button type="button" disabled={!comment.trim() || sending} onClick={() => send(0, currency)} className="bg-primary text-primary-foreground min-h-12 w-full rounded-lg text-lg font-semibold disabled:opacity-50">
              {sending ? t("sending") : t("sendMessage")}
            </button>
          )}
        </div>
      </details>
    </section>
  );
}
