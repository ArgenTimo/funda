"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { turnstileToken, warmTurnstile } from "./turnstile";

/** 1–5 stars and a few words, during the show and for 12 hours after (docs/01). */
export function ReviewForm({ performanceId, siteKey }: { performanceId: string; siteKey: string }) {
  const t = useTranslations("live.review");
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setState("sending");
    setError(null);
    try {
      const token = await turnstileToken(siteKey);
      const response = await fetch("/api/review", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ performanceId, rating, ...(text.trim() ? { text: text.trim() } : {}), turnstileToken: token }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (response.ok || body.error === "already_reviewed") {
        setState("done");
        return;
      }
      setError(t.has(`errors.${body.error}`) ? t(`errors.${body.error}`) : t("errors.generic"));
    } catch {
      setError(t("errors.offline"));
    }
    setState("idle");
  }

  if (state === "done") {
    return (
      <section className="bg-secondary rounded-xl p-4" aria-live="polite">
        <p className="text-base font-medium">{t("thanks")}</p>
      </section>
    );
  }

  return (
    <section className="space-y-3 rounded-xl border p-4" onPointerDown={warmTurnstile}>
      <h2 className="text-xl font-semibold">{t("title")}</h2>
      <div className="flex gap-1" role="radiogroup" aria-label={t("stars")}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={rating === n}
            aria-label={t("starLabel", { n })}
            onClick={() => setRating(n)}
            className={`size-12 rounded-md text-3xl ${n <= rating ? "text-primary" : "text-muted-foreground"}`}
          >
            {n <= rating ? "★" : "☆"}
          </button>
        ))}
      </div>
      {rating > 0 ? (
        <>
          <label className="block space-y-1">
            <span className="text-base font-medium">{t("text")}</span>
            <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={3} className="border-input bg-background w-full rounded-md border px-3 py-2 text-base" />
          </label>
          {error ? (
            <p role="alert" className="border-destructive text-destructive rounded-md border px-3 py-2 text-base">
              {error}
            </p>
          ) : null}
          <button type="button" disabled={state === "sending"} onClick={send} className="bg-primary text-primary-foreground min-h-12 w-full rounded-lg text-lg font-semibold disabled:opacity-60">
            {t("send")}
          </button>
        </>
      ) : null}
    </section>
  );
}
