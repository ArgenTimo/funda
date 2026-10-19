import { getTranslations, setRequestLocale } from "next-intl/server";

import { ConfirmButton } from "@/components/dashboard/confirm-button";
import { FormStatus } from "@/components/dashboard/form-status";
import { LocaleInput } from "@/components/dashboard/locale-input";
import { Button } from "@/components/ui/button";
import { contactLink } from "@/lib/domain/contact";
import { formatMoney, isCurrency } from "@/lib/domain/currency";
import type { InboxRequestStatus } from "@/lib/domain/inbox-request";
import { DEFAULT_TIME_ZONE } from "@/lib/time";
import { answerBookingAction, answerEventAction, hideReviewAction } from "@/server/actions/dashboard";
import { requireArtist } from "@/server/auth";
import { getDb } from "@/server/db";
import { getInbox } from "@/server/services/inbox";

// The artist's inbox (docs/01 "Artist — dashboard"): what bars and party hosts asked for, and what
// listeners said. New first; one tap to the person's own contact; the answer is recorded here.

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; error?: string }> };

const SEP = " · ";
const STAR = "★";
const NO_STAR = "☆";

export default async function InboxPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const actor = await requireArtist(locale);
  const { bookings, events, reviews } = await getInbox(getDb(), actor);
  const t = await getTranslations("dashboard.inbox");
  const when = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: DEFAULT_TIME_ZONE });
  const time = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: DEFAULT_TIME_ZONE });
  const day = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: DEFAULT_TIME_ZONE });

  const Contact = ({ value }: { value: string }) => {
    const link = contactLink(value);
    return (
      <div className="space-y-1">
        <p className="text-base break-words">{t("contact", { contact: value })}</p>
        {link ? (
          <a href={link.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-base font-medium underline underline-offset-4">
            {t(`write.${link.kind}`)}
          </a>
        ) : null}
      </div>
    );
  };

  /** The buttons a request in this status can take: accept and decline while new, cancel once accepted. */
  const Answers = ({ id, status, action, label, accept }: { id: string; status: InboxRequestStatus; action: (form: FormData) => Promise<void>; label: string; accept: string }) =>
    status === "new" ? (
      <div className="flex flex-wrap gap-2">
        <form action={action}>
          <LocaleInput locale={locale} />
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="to" value="accepted" />
          <Button type="submit" aria-label={`${accept}${SEP}${label}`}>
            {accept}
          </Button>
        </form>
        <form action={action}>
          <LocaleInput locale={locale} />
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="to" value="declined" />
          <ConfirmButton label={t("decline")} confirmLabel={t("declineConfirm")} ariaLabel={`${t("decline")}${SEP}${label}`} confirmAriaLabel={`${t("declineConfirm")}${SEP}${label}`} />
        </form>
      </div>
    ) : status === "accepted" ? (
      <form action={action}>
        <LocaleInput locale={locale} />
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="to" value="cancelled" />
        <ConfirmButton label={t("cancel")} confirmLabel={t("cancelConfirm")} ariaLabel={`${t("cancel")}${SEP}${label}`} confirmAriaLabel={`${t("cancelConfirm")}${SEP}${label}`} />
      </form>
    ) : null;

  const badge = (status: InboxRequestStatus) => (
    <span className={`rounded-full px-2 py-0.5 text-base font-medium ${status === "new" ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>{t(`status.${status}`)}</span>
  );

  const nothing = bookings.length === 0 && events.length === 0 && reviews.length === 0;

  return (
    <section className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-muted-foreground text-base">{t("lead")}</p>
      </div>
      <FormStatus {...await searchParams} />
      {nothing ? <p className="text-muted-foreground text-base">{t("empty")}</p> : null}

      {bookings.length > 0 ? (
        <section className="space-y-3" aria-labelledby="inbox-bookings">
          <h2 id="inbox-bookings" className="text-xl font-semibold">{t("bookings")}</h2>
          <ul className="space-y-3">
            {bookings.map((r) => {
              const label = `${r.venueName}${SEP}${when.format(r.startsAt)}`;
              return (
                <li key={r.id} className="space-y-2 rounded-lg border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-lg font-semibold">{r.venueName}</p>
                    {badge(r.status)}
                  </div>
                  <p className="text-base first-letter:uppercase">{r.endsAt ? `${when.format(r.startsAt)}${SEP}${t("until", { time: time.format(r.endsAt) })}` : when.format(r.startsAt)}</p>
                  {r.message ? <p className="text-base whitespace-pre-line">{t("message", { message: r.message })}</p> : null}
                  <Contact value={r.contact} />
                  {r.status === "accepted" && r.inSchedule ? <p className="text-muted-foreground text-base">{t("inSchedule")}</p> : null}
                  {r.status === "cancelled" || r.status === "declined" ? <p className="text-muted-foreground text-base">{t("tellThem")}</p> : null}
                  <Answers id={r.id} status={r.status} action={answerBookingAction} label={label} accept={t("acceptBooking")} />
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {events.length > 0 ? (
        <section className="space-y-3" aria-labelledby="inbox-events">
          <h2 id="inbox-events" className="text-xl font-semibold">{t("events")}</h2>
          <ul className="space-y-3">
            {events.map((r) => {
              const label = `${t(`types.${r.eventType}`)}${SEP}${when.format(r.startsAt)}`;
              const details = [
                [r.city, r.place].filter(Boolean).join(SEP),
                r.guests ? t("guests", { count: r.guests }) : null,
                r.budget !== null && r.currency && isCurrency(r.currency) ? t("budget", { amount: formatMoney(r.budget, r.currency, locale) }) : null,
              ].filter(Boolean);
              return (
                <li key={r.id} className="space-y-2 rounded-lg border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-lg font-semibold">{t("eventLine", { type: t(`types.${r.eventType}`), duration: t("hours", { hours: r.durationMin / 60 }) })}</p>
                    {badge(r.status)}
                  </div>
                  <p className="text-base first-letter:uppercase">{when.format(r.startsAt)}</p>
                  {details.map((line) => (
                    <p key={line} className="text-base">
                      {line}
                    </p>
                  ))}
                  {r.message ? <p className="text-base whitespace-pre-line">{t("message", { message: r.message })}</p> : null}
                  <Contact value={r.contact} />
                  {r.status === "cancelled" || r.status === "declined" ? <p className="text-muted-foreground text-base">{t("tellThem")}</p> : null}
                  <Answers id={r.id} status={r.status} action={answerEventAction} label={label} accept={t("accept")} />
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {reviews.length > 0 ? (
        <section className="space-y-3" aria-labelledby="inbox-reviews">
          <h2 id="inbox-reviews" className="text-xl font-semibold">{t("reviews")}</h2>
          <ul className="space-y-3">
            {reviews.map((r) => (
              <li key={r.id} className={`space-y-2 rounded-lg border p-4 ${r.hidden ? "opacity-70" : ""}`}>
                <p className="text-lg tracking-wider">
                  <span aria-hidden="true">{STAR.repeat(r.rating) + NO_STAR.repeat(5 - r.rating)}</span>
                  <span className="sr-only">{t("ratingLabel", { n: r.rating })}</span>
                </p>
                <p className="text-base whitespace-pre-line">{r.text?.trim() ? r.text : t("noText")}</p>
                <p className="text-muted-foreground text-base">{[r.authorKind === "venue" ? t("fromVenue") : t("fromListener"), day.format(r.createdAt), r.hidden ? t("hidden") : null].filter(Boolean).join(SEP)}</p>
                <form action={hideReviewAction}>
                  <LocaleInput locale={locale} />
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="hidden" value={r.hidden ? "0" : "1"} />
                  <Button type="submit" variant="ghost">
                    {r.hidden ? t("show") : t("hide")}
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </section>
  );
}
