import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";

import { ActionForm } from "@/components/dashboard/action-form";
import { Field } from "@/components/dashboard/field";
import { FormStatus } from "@/components/dashboard/form-status";
import { LocaleInput } from "@/components/dashboard/locale-input";
import { StageScreen } from "@/components/stage/stage-screen";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { Link } from "@/lib/i18n/navigation";
import { hasModule } from "@/lib/modules";
import { DEFAULT_TIME_ZONE } from "@/lib/time";
import { startShowAction } from "@/server/actions/stage";
import { requireArtist } from "@/server/auth";
import { getDb } from "@/server/db";
import { listVenues } from "@/server/services/schedule";
import { getStage, getStageHome } from "@/server/services/stage";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ error?: string }> };

async function PayoutFields({ prefix, venues }: { prefix: string; venues: Array<{ id: string; name: string }> }) {
  const t = await getTranslations("stage.start");
  return (
    <>
      <Field id={`${prefix}-payoutMode`} label={t("payoutMode")} hint={t("payoutModeHint")}>
        <Select id={`${prefix}-payoutMode`} name="payoutMode" defaultValue="artist_direct">
          <option value="artist_direct">{t("payoutModes.artist_direct")}</option>
          <option value="via_venue">{t("payoutModes.via_venue")}</option>
        </Select>
      </Field>
      <Field id={`${prefix}-payoutVenueId`} label={t("payoutVenue")}>
        <Select id={`${prefix}-payoutVenueId`} name="payoutVenueId" defaultValue="">
          <option value="">{t("payoutVenueNone")}</option>
          {venues.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </Select>
      </Field>
    </>
  );
}

export default async function StagePage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const actor = await requireArtist(locale);
  const t = await getTranslations("stage");
  const db = getDb();

  if (!hasModule(actor, "live")) {
    return (
      <main className="mx-auto max-w-md space-y-4 px-4 py-10">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-base">{t("moduleOff")}</p>
        <Link href="/dashboard/settings" className="text-base underline">
          {t("toSettings")}
        </Link>
      </main>
    );
  }

  const state = await getStage(db, actor);
  if (state) {
    const all = await getMessages();
    const venues = await listVenues(db);
    return (
      <NextIntlClientProvider messages={{ stage: all.stage }}>
        <StageScreen initial={state} locale={locale} venues={venues.map(({ id, name }) => ({ id, name }))} />
      </NextIntlClientProvider>
    );
  }

  const [{ startable }, venues] = await Promise.all([getStageHome(db, actor, new Date()), listVenues(db)]);
  const when = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: DEFAULT_TIME_ZONE });

  return (
    <main className="mx-auto max-w-md space-y-6 px-4 py-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <Link href="/dashboard" className="inline-flex min-h-11 items-center text-base underline">
          {t("toDashboard")}
        </Link>
      </div>
      <FormStatus {...await searchParams} />

      {startable.map((show) => (
        <section key={show.id} className="space-y-4 rounded-lg border p-4">
          <h2 className="text-lg font-medium">{t("start.scheduled", { when: when.format(show.startsAt), venue: show.venueName ?? t("start.noVenue") })}</h2>
          <ActionForm action={startShowAction} className="space-y-4">
            <LocaleInput locale={locale} />
            <input type="hidden" name="performanceId" value={show.id} />
            <PayoutFields prefix={show.id} venues={venues} />
            <Button type="submit" size="lg" className="w-full">
              {t("start.startScheduled")}
            </Button>
          </ActionForm>
        </section>
      ))}

      <section className="space-y-4 rounded-lg border p-4">
        <h2 className="text-lg font-medium">{t("start.now")}</h2>
        <ActionForm action={startShowAction} className="space-y-4">
          <LocaleInput locale={locale} />
          <Field id="now-venueId" label={t("start.venue")}>
            <Select id="now-venueId" name="venueId" defaultValue="">
              <option value="">{t("start.noVenue")}</option>
              {venues.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </Select>
          </Field>
          <PayoutFields prefix="now" venues={venues} />
          <Button type="submit" size="lg" className="w-full">
            {t("start.startNow")}
          </Button>
        </ActionForm>
      </section>
    </main>
  );
}
