"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";

import { formatMoney, isCurrency, minorDigits, moneyLocale, parseAmount, toLocaleInputValue, type CurrencyCode } from "@/lib/domain/currency";
import { formatApprox, type Rates } from "@/lib/domain/fx";
import { requestMinimumIn } from "@/lib/domain/request-minimum";
import type { RequestStatus } from "@/server/services/listener-requests";
import { PayoutList } from "./payout-list";
import { turnstileToken, warmTurnstile } from "./turnstile";

const STORE_KEY = "funda.request";
const POLL_MS = 5000;

type Song = { id: string; title: string; minUsd: number | null };
type Saved = { performanceId: string; requestId: string; token: string };

function readSaved(performanceId: string): Saved | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORE_KEY) ?? "null") as Saved | null;
    return saved?.performanceId === performanceId ? saved : null;
  } catch {
    return null;
  }
}

function writeSaved(saved: Saved | null) {
  try {
    if (saved) window.localStorage.setItem(STORE_KEY, JSON.stringify(saved));
    else window.localStorage.removeItem(STORE_KEY);
  } catch {
    // Without storage the status stays on screen until the page is closed.
  }
}

/**
 * Request a song (docs/05 "Paid song request"): choose, offer at least the minimum, wait. Only an
 * accepted request shows how to pay; a declined one never asks for money.
 */
export function RequestSong({
  performanceId,
  songs,
  local,
  canPay,
  rates: rateStrings,
  locale,
  siteKey,
}: {
  performanceId: string;
  songs: Song[];
  /** The account's currency; the details themselves arrive only once a request is accepted. */
  local: CurrencyCode;
  canPay: boolean;
  rates: Partial<Record<CurrencyCode, string>>;
  locale: string;
  siteKey: string;
}) {
  const t = useTranslations("live.request");
  const rates = useMemo<Rates>(() => Object.fromEntries(Object.entries(rateStrings).map(([c, r]) => [c, BigInt(r!)])) as Rates, [rateStrings]);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [status, setStatus] = useState<RequestStatus | null>(null);
  const [songId, setSongId] = useState("");
  const [amount, setAmount] = useState("");
  const [comment, setComment] = useState("");
  const [contact, setContact] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const choices = canPay ? songs : songs.filter((s) => !s.minUsd);
  const [copied, setCopied] = useState(false);

  async function copyAmount(minor: number, currency: CurrencyCode) {
    try {
      await navigator.clipboard.writeText(String(Math.round(minor / 10 ** minorDigits(currency))));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  // eslint-disable-next-line react-hooks/set-state-in-effect -- a request made earlier lives in this device's storage, read after mount
  useEffect(() => setSaved(readSaved(performanceId)), [performanceId]);

  useEffect(() => {
    if (!saved) return;
    let stop = false;
    const check = async () => {
      try {
        const response = await fetch(`/api/request/${saved.requestId}?token=${encodeURIComponent(saved.token)}`, { cache: "no-store" });
        if (stop) return;
        if (response.status === 404) {
          // A request this device no longer owns (another show, a cleared database): start fresh.
          writeSaved(null);
          setSaved(null);
          return;
        }
        if (!response.ok) return;
        const next = (await response.json()) as RequestStatus;
        setStatus(next);
        if (next.status === "declined" || next.status === "played" || next.status === "not_played") clearInterval(id);
      } catch {
        // The next check tries again.
      }
    };
    void check();
    const id = setInterval(check, POLL_MS);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [saved]);

  const song = songs.find((s) => s.id === songId);
  // The minimum in the account's currency, rounded up to a whole unit: nobody transfers centavos.
  const minLocal = song?.minUsd ? requestMinimumIn(song.minUsd, local, rates) : null;

  async function send() {
    setError(null);
    const offered = amount.trim() ? parseAmount(amount, local) : (minLocal ?? 0);
    if (!song || offered === null) {
      setError(t("errors.invalid"));
      return;
    }
    setBusy(true);
    try {
      const token = await turnstileToken(siteKey);
      const response = await fetch(`/api/p/${performanceId}/request`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          songId: song.id,
          amount: offered,
          currency: local,
          ...(comment.trim() ? { comment: comment.trim() } : {}),
          ...(contact.trim() ? { contact: contact.trim() } : {}),
          turnstileToken: token,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as { requestId?: string; token?: string; error?: string };
      if (response.ok && body.requestId && body.token) {
        const next = { performanceId, requestId: body.requestId, token: body.token };
        writeSaved(next);
        setSaved(next);
      } else {
        setError(t.has(`errors.${body.error}`) ? t(`errors.${body.error}`) : t("errors.generic"));
      }
    } catch {
      setError(t("errors.offline"));
    } finally {
      setBusy(false);
    }
  }

  async function paid() {
    if (!saved) return;
    setBusy(true);
    setError(null);
    try {
      const token = await turnstileToken(siteKey);
      const response = await fetch(`/api/request/${saved.requestId}/paid`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: saved.token, turnstileToken: token }),
      });
      if (response.ok) setStatus((s) => (s ? { ...s, status: "paid_claimed", payoutMethods: [] } : s));
      else setError(t("errors.generic"));
    } catch {
      setError(t("errors.offline"));
    } finally {
      setBusy(false);
    }
  }

  const errorBox = error ? (
    <p role="alert" className="border-destructive text-destructive rounded-md border px-3 py-2 text-base">
      {error}
    </p>
  ) : null;

  if (saved && status) {
    const finished = status.status === "declined" || status.status === "played" || status.status === "not_played";
    return (
      <section className="space-y-3 rounded-xl border-2 p-4" aria-live="polite">
        <p className="text-muted-foreground text-base">{t("songLine", { title: status.title })}</p>
        <h2 className="text-xl font-semibold">{status.position < 0 && (status.status === "accepted" || status.status === "paid_claimed" || status.status === "paid_confirmed")
            ? t(`statusOut.${status.status}`)
            : t(`status.${status.status}`, { position: status.position })}</h2>
        {status.status === "accepted" && status.amount > 0 && isCurrency(status.currency) ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <p className="flex-1 text-lg font-semibold">{t(status.currency === "ARS" ? "payNowPesos" : "payNow", { amount: formatMoney(status.amount, status.currency, locale) })}</p>
              <button type="button" onClick={() => copyAmount(status.amount, status.currency as CurrencyCode)} className="border-input min-h-11 rounded-md border px-3 text-base font-medium">
                {copied ? t("copied") : t("copyAmount")}
              </button>
            </div>
            <PayoutList methods={status.payoutMethods} amount={status.amount} currency={status.currency} />
            {errorBox}
            <button type="button" disabled={busy} onClick={paid} className="bg-primary text-primary-foreground min-h-14 w-full rounded-lg text-lg font-semibold disabled:opacity-60">
              {t("sent")}
            </button>
          </>
        ) : null}
        {finished ? (
          <button
            type="button"
            className="min-h-11 text-base underline"
            onClick={() => {
              writeSaved(null);
              setSaved(null);
              setStatus(null);
            }}
          >
            {t("another")}
          </button>
        ) : null}
      </section>
    );
  }

  if (choices.length === 0) return null;
  return (
    <section className="space-y-3 rounded-xl border p-4" onPointerDown={warmTurnstile}>
      <h2 className="text-xl font-semibold">{t("title")}</h2>
      <p className="text-muted-foreground text-sm">{t("hint")}</p>
      <label className="block space-y-1">
        <span className="text-base font-medium">{t("song")}</span>
        <select value={songId} onChange={(e) => setSongId(e.target.value)} className="border-input bg-background h-11 w-full rounded-md border px-3 text-base">
          <option value="">{t("pick")}</option>
          {choices.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </select>
      </label>
      {song && canPay ? (
        <label className="block space-y-1">
          <span className="text-base font-medium">{t("amount", { currency: local })}</span>
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            placeholder={minLocal ? toLocaleInputValue(minLocal, local, moneyLocale(locale)).replace(/[.,]0+$/, "") : "0"}
            className="border-input bg-background h-11 w-full rounded-md border px-3 text-base"
          />
          <span className="text-muted-foreground block text-sm">
            {minLocal && song.minUsd ? t("minimum", { amount: formatApprox(minLocal, local, locale), usd: formatMoney(song.minUsd, "USD", locale) }) : t("noMinimum")}
          </span>
        </label>
      ) : null}
      {song ? (
        <>
          <label className="block space-y-1">
            <span className="text-base font-medium">{t("comment")}</span>
            <input value={comment} onChange={(e) => setComment(e.target.value)} maxLength={200} placeholder={t("commentExample")} className="border-input bg-background h-11 w-full rounded-md border px-3 text-base" />
          </label>
          <label className="block space-y-1">
            <span className="text-base font-medium">{t("contact")}</span>
            <input value={contact} onChange={(e) => setContact(e.target.value)} maxLength={120} className="border-input bg-background h-11 w-full rounded-md border px-3 text-base" />
          </label>
          {errorBox}
          <button type="button" disabled={busy} onClick={send} className="bg-primary text-primary-foreground min-h-12 w-full rounded-lg text-lg font-semibold disabled:opacity-60">
            {busy ? t("sending") : t("send")}
          </button>
          <p className="text-muted-foreground text-sm">{t("acceptFirst")}</p>
        </>
      ) : null}
    </section>
  );
}
