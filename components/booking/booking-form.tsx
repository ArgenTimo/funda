"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { warmTurnstile } from "@/components/live/turnstile";
import { DEFAULT_TIME_ZONE, utcToZonedLocal } from "@/lib/time";
import { filled, sendPublic } from "./send-public";

type Slot = { startsAt: string; endsAt: string; weekly: boolean };

const SEP = " · ";
const DASH = "–";

/** Free dates to tap, then a short form; a bar owner books from a phone in 30 seconds (docs/01). */
export function BookingForm({ artistSlug, slots, locale, siteKey }: { artistSlug: string; slots: Slot[]; locale: string; siteKey: string }) {
  const t = useTranslations("booking");
  const [fields, setFields] = useState({ venueName: "", contact: "", date: "", from: "", to: "", message: "" });
  const [picked, setPicked] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  const day = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", timeZone: DEFAULT_TIME_ZONE });
  const hour = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", timeZone: DEFAULT_TIME_ZONE });
  const set = (name: keyof typeof fields) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setFields((f) => ({ ...f, [name]: e.target.value }));
    // A date or time changed by hand is no longer the free date that was tapped.
    if (name === "date" || name === "from" || name === "to") setPicked(null);
  };

  function pick(slot: Slot) {
    const start = utcToZonedLocal(new Date(slot.startsAt));
    setPicked(slot.startsAt);
    setFields((f) => ({ ...f, date: start.slice(0, 10), from: start.slice(11), to: utcToZonedLocal(new Date(slot.endsAt)).slice(11) }));
    document.getElementById("booking-venue")?.focus();
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    setError(null);
    const failed = await sendPublic("/api/booking-request", { artistSlug, ...filled(fields) }, siteKey);
    if (failed === null) {
      setState("sent");
      return;
    }
    setError(t.has(`form.errors.${failed}`) ? t(`form.errors.${failed}`) : t("form.errors.generic"));
    setState("idle");
  }

  if (state === "sent") {
    return (
      <section className="bg-secondary space-y-3 rounded-xl p-4" aria-live="polite">
        <p className="text-lg font-medium">{t("form.sent", { contact: fields.contact.trim() })}</p>
        <button
          type="button"
          onClick={() => {
            setFields((f) => ({ ...f, date: "", from: "", to: "", message: "" }));
            setPicked(null);
            setState("idle");
          }}
          className="min-h-11 text-base font-medium underline underline-offset-4"
        >
          {t("form.another")}
        </button>
      </section>
    );
  }

  const input = "border-input bg-background min-h-12 w-full rounded-md border px-3 text-base";
  return (
    <div className="space-y-8" onPointerDown={warmTurnstile}>
      {slots.length > 0 ? (
        <section className="space-y-3" aria-labelledby="slots">
          <h2 id="slots" className="text-xl font-semibold">{t("slots")}</h2>
          <ul className="space-y-2">
            {slots.map((slot) => {
              const chosen = picked === slot.startsAt;
              const hours = `${hour.format(new Date(slot.startsAt))}${DASH}${hour.format(new Date(slot.endsAt))}`;
              return (
                <li key={slot.startsAt}>
                  <button
                    type="button"
                    aria-pressed={chosen}
                    onClick={() => pick(slot)}
                    className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-md border px-3 py-2 text-start text-base ${chosen ? "border-primary bg-secondary" : ""}`}
                  >
                    <span>
                      <span className="block font-medium first-letter:uppercase">{day.format(new Date(slot.startsAt))}</span>
                      <span className="text-muted-foreground block">{slot.weekly ? `${hours}${SEP}${t("weekly")}` : hours}</span>
                    </span>
                    <span className="text-muted-foreground shrink-0">{chosen ? t("picked") : t("pick")}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <form onSubmit={send} className="space-y-4 rounded-xl border p-4">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold">{t("form.title")}</h2>
          {slots.length > 0 ? <p className="text-muted-foreground text-base">{t("form.anyDate")}</p> : null}
        </div>
        <label className="block space-y-1">
          <span className="text-base font-medium">{t("form.venueName")}</span>
          <input id="booking-venue" required maxLength={120} value={fields.venueName} onChange={set("venueName")} autoComplete="organization" className={input} />
        </label>
        <label className="block space-y-1">
          <span className="text-base font-medium">{t("form.contact")}</span>
          <input required minLength={3} maxLength={120} value={fields.contact} onChange={set("contact")} autoComplete="tel" className={input} />
          <span className="text-muted-foreground block text-base">{t("form.contactHint")}</span>
        </label>
        <label className="block space-y-1">
          <span className="text-base font-medium">{t("form.date")}</span>
          <input type="date" required value={fields.date} onChange={set("date")} className={input} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-base font-medium">{t("form.from")}</span>
            <input type="time" required value={fields.from} onChange={set("from")} className={input} />
          </label>
          <label className="block space-y-1">
            <span className="text-base font-medium">{t("form.to")}</span>
            <input type="time" value={fields.to} onChange={set("to")} className={input} />
          </label>
        </div>
        <label className="block space-y-1">
          <span className="text-base font-medium">{t("form.message")}</span>
          <textarea rows={3} maxLength={1000} value={fields.message} onChange={set("message")} className="border-input bg-background w-full rounded-md border px-3 py-2 text-base" />
        </label>
        {error ? (
          <p role="alert" className="border-destructive text-destructive rounded-md border px-3 py-2 text-base">
            {error}
          </p>
        ) : null}
        <button type="submit" disabled={state === "sending"} className="bg-primary text-primary-foreground min-h-12 w-full rounded-lg text-lg font-semibold disabled:opacity-60">
          {state === "sending" ? t("form.sending") : t("form.send")}
        </button>
      </form>
    </div>
  );
}
