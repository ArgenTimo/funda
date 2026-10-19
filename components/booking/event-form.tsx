"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { warmTurnstile } from "@/components/live/turnstile";
import { Link } from "@/lib/i18n/navigation";
import { currencies, isCurrency, parseAmount } from "@/lib/domain/currency";
import { filled, sendPublic } from "./send-public";

const TYPES = ["birthday", "wedding", "corporate", "other"] as const;
const DURATIONS = [60, 90, 120, 180, 240, 300];

/** "Invite to your event" (docs/01): one short form, no account; the answer goes to the contact. */
export function EventForm({ artistSlug, artistName, profile, siteKey }: { artistSlug: string; artistName: string; profile: boolean; siteKey: string }) {
  const t = useTranslations("event");
  const [eventType, setEventType] = useState<(typeof TYPES)[number]>("birthday");
  const [fields, setFields] = useState({ date: "", time: "", city: "", place: "", guests: "", budget: "", contact: "", message: "" });
  const [durationMin, setDurationMin] = useState(120);
  const [currency, setCurrency] = useState("ARS");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const set = (name: keyof typeof fields) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setFields((f) => ({ ...f, [name]: e.target.value }));

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const budget = fields.budget.trim() && isCurrency(currency) ? parseAmount(fields.budget, currency) : undefined;
    if (budget === null) {
      setError(t("budgetInvalid"));
      return;
    }
    setState("sending");
    const guests = fields.guests.trim() ? Number(fields.guests) : undefined;
    const failed = await sendPublic(
      "/api/event-request",
      {
        artistSlug,
        eventType,
        durationMin,
        ...filled({ date: fields.date, time: fields.time, city: fields.city, place: fields.place, contact: fields.contact, message: fields.message }),
        ...(guests !== undefined && Number.isInteger(guests) ? { guests } : {}),
        ...(budget !== undefined ? { budget, currency } : {}),
      },
      siteKey,
    );
    if (failed === null) {
      setState("sent");
      return;
    }
    setError(t.has(`errors.${failed}`) ? t(`errors.${failed}`) : t("errors.generic"));
    setState("idle");
  }

  if (state === "sent") {
    return (
      <section className="bg-secondary space-y-3 rounded-xl p-4" aria-live="polite">
        <p className="text-lg font-medium">{t("sent", { contact: fields.contact.trim() })}</p>
        {profile ? (
          <Link href={`/a/${artistSlug}`} className="inline-flex min-h-11 items-center text-base font-medium underline underline-offset-4">
            {t("back", { name: artistName })}
          </Link>
        ) : null}
      </section>
    );
  }

  const input = "border-input bg-background min-h-12 w-full rounded-md border px-3 text-base";
  return (
    <form onSubmit={send} onPointerDown={warmTurnstile} className="space-y-4">
      <fieldset className="space-y-2">
        <legend className="text-base font-medium">{t("type")}</legend>
        <div className="grid grid-cols-2 gap-2">
          {TYPES.map((type) => (
            <label key={type} className={`flex min-h-12 items-center gap-2 rounded-md border px-3 text-base ${eventType === type ? "border-primary bg-secondary" : ""}`}>
              <input type="radio" name="eventType" value={type} checked={eventType === type} onChange={() => setEventType(type)} className="size-5" />
              {t(`types.${type}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1">
          <span className="text-base font-medium">{t("date")}</span>
          <input type="date" required value={fields.date} onChange={set("date")} className={input} />
        </label>
        <label className="block space-y-1">
          <span className="text-base font-medium">{t("time")}</span>
          <input type="time" required value={fields.time} onChange={set("time")} className={input} />
        </label>
      </div>
      <label className="block space-y-1">
        <span className="text-base font-medium">{t("duration")}</span>
        <select value={durationMin} onChange={(e) => setDurationMin(Number(e.target.value))} className={input}>
          {DURATIONS.map((minutes) => (
            <option key={minutes} value={minutes}>
              {t("hours", { hours: minutes / 60 })}
            </option>
          ))}
        </select>
      </label>
      <label className="block space-y-1">
        <span className="text-base font-medium">{t("city")}</span>
        <input required maxLength={80} value={fields.city} onChange={set("city")} autoComplete="address-level2" className={input} />
      </label>
      <label className="block space-y-1">
        <span className="text-base font-medium">{t("place")}</span>
        <input maxLength={160} value={fields.place} onChange={set("place")} className={input} />
      </label>
      <label className="block space-y-1">
        <span className="text-base font-medium">{t("guests")}</span>
        <input inputMode="numeric" pattern="[1-9][0-9]*" maxLength={6} value={fields.guests} onChange={set("guests")} className={input} />
      </label>
      <div className="grid grid-cols-[1fr_auto] gap-3">
        <label className="block space-y-1">
          <span className="text-base font-medium">{t("budget")}</span>
          <input inputMode="decimal" maxLength={16} value={fields.budget} onChange={set("budget")} className={input} />
        </label>
        <label className="block space-y-1">
          <span className="text-base font-medium">{t("currency")}</span>
          <select value={currency} onChange={(e) => setCurrency(e.target.value)} className={input}>
            {currencies.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block space-y-1">
        <span className="text-base font-medium">{t("contact")}</span>
        <input required minLength={3} maxLength={120} value={fields.contact} onChange={set("contact")} autoComplete="tel" className={input} />
        <span className="text-muted-foreground block text-base">{t("contactHint")}</span>
      </label>
      <label className="block space-y-1">
        <span className="text-base font-medium">{t("message")}</span>
        <textarea rows={3} maxLength={1000} value={fields.message} onChange={set("message")} className="border-input bg-background w-full rounded-md border px-3 py-2 text-base" />
      </label>
      {error ? (
        <p role="alert" className="border-destructive text-destructive rounded-md border px-3 py-2 text-base">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={state === "sending"} className="bg-primary text-primary-foreground min-h-12 w-full rounded-lg text-lg font-semibold disabled:opacity-60">
        {state === "sending" ? t("sending") : t("send")}
      </button>
    </form>
  );
}
