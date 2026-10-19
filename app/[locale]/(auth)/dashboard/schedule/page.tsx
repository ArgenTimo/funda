import { getTranslations, setRequestLocale } from "next-intl/server";

import { ActionForm } from "@/components/dashboard/action-form";
import { ConfirmButton } from "@/components/dashboard/confirm-button";
import { Field } from "@/components/dashboard/field";
import { FormStatus } from "@/components/dashboard/form-status";
import { LocaleInput } from "@/components/dashboard/locale-input";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { DEFAULT_TIME_ZONE, utcToZonedLocal } from "@/lib/time";
import { addShow, cancelShowAction, saveShow } from "@/server/actions/dashboard";
import { requireArtist } from "@/server/auth";
import { getDb } from "@/server/db";
import { listPrivateEvents, listShows, listVenues } from "@/server/services/schedule";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; error?: string }> };

type Venue = { id: string; name: string };

async function ShowFields({ prefix, venues, values }: { prefix: string; venues: Venue[]; values?: { venueId: string | null; startsAt: Date; endsAt: Date | null } }) {
  const t = await getTranslations("dashboard.schedule");
  return (
    <>
      <Field id={`${prefix}-venue`} label={t("venue")}>
        <Select id={`${prefix}-venue`} name="venueId" defaultValue={values?.venueId ?? ""}>
          <option value="">{t("noVenue")}</option>
          {venues.map((venue) => (
            <option key={venue.id} value={venue.id}>
              {venue.name}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${prefix}-starts`} label={t("startsAt")}>
          <Input id={`${prefix}-starts`} name="startsAt" type="datetime-local" required defaultValue={values ? utcToZonedLocal(values.startsAt) : ""} />
        </Field>
        <Field id={`${prefix}-ends`} label={t("endsAt")}>
          <Input id={`${prefix}-ends`} name="endsAt" type="datetime-local" defaultValue={values?.endsAt ? utcToZonedLocal(values.endsAt) : ""} />
        </Field>
      </div>
    </>
  );
}

export default async function SchedulePage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const db = getDb();
  const actor = await requireArtist(locale);
  const [{ upcoming, past }, venues, privateEvents] = await Promise.all([listShows(db, actor, new Date()), listVenues(db), listPrivateEvents(db, actor, new Date())]);
  const tInbox = await getTranslations("dashboard.inbox");
  const t = await getTranslations("dashboard.schedule");
  const when = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: DEFAULT_TIME_ZONE });

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="text-muted-foreground text-base">{t("timeZoneNote")}</p>
      <FormStatus {...await searchParams} />
      {upcoming.length > 0 ? (
        <ul className="space-y-4">
          {upcoming.map((show) => (
            <li key={show.id} className="space-y-3 rounded-lg border p-4">
              <p className="text-base font-medium">{t("showLine", { when: when.format(show.startsAt), venue: show.venueName ?? t("noVenue") })}</p>
              {show.status === "scheduled" ? (
                <>
                  <details>
                    <summary className="min-h-11 cursor-pointer text-base">{t("edit")}</summary>
                    <ActionForm action={saveShow} className="mt-3 space-y-4">
                      <LocaleInput locale={locale} />
                      <input type="hidden" name="id" value={show.id} />
                      <ShowFields prefix={show.id} venues={venues} values={show} />
                      <Button type="submit">{t("save")}</Button>
                    </ActionForm>
                  </details>
                  <form action={cancelShowAction}>
                    <LocaleInput locale={locale} />
                    <input type="hidden" name="id" value={show.id} />
                    <ConfirmButton
                      label={t("cancel")}
                      confirmLabel={t("cancelConfirm")}
                      ariaLabel={t("cancelLabel", { show: t("showLine", { when: when.format(show.startsAt), venue: show.venueName ?? t("noVenue") }) })}
                      confirmAriaLabel={t("cancelConfirmLabel", { show: t("showLine", { when: when.format(show.startsAt), venue: show.venueName ?? t("noVenue") }) })}
                    />
                  </form>
                </>
              ) : (
                <p className="text-sm">{t(`status.${show.status}`)}</p>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {privateEvents.length > 0 ? (
        <section className="space-y-2" aria-labelledby="private-events">
          <h2 id="private-events" className="text-lg font-medium">{t("privateEvents")}</h2>
          <p className="text-muted-foreground text-base">{t("privateEventsHint")}</p>
          <ul className="divide-y rounded-lg border">
            {privateEvents.map((e) => (
              <li key={e.id} className="p-3 text-base">
                {t("showLine", { when: when.format(e.startsAt), venue: `${tInbox(`types.${e.eventType}`)} · ${e.city}` })}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <details className="rounded-lg border p-4" open={upcoming.length === 0}>
        <summary className="min-h-11 cursor-pointer text-lg font-medium">{t("add")}</summary>
        <ActionForm action={addShow} className="mt-4 space-y-4">
          <LocaleInput locale={locale} />
          <ShowFields prefix="new" venues={venues} />
          <Button type="submit">{t("addSubmit")}</Button>
        </ActionForm>
      </details>
      {past.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-lg font-medium">{t("past")}</h2>
          <ul className="divide-y rounded-lg border">
            {past.map((show) => (
              <li key={show.id} className="text-muted-foreground p-3 text-base">
                {t("pastLine", { when: when.format(show.startsAt), venue: show.venueName ?? t("noVenue"), status: t(`status.${show.status}`) })}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </section>
  );
}
