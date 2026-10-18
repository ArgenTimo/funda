import { getTranslations, setRequestLocale } from "next-intl/server";

import { CheckboxField, Field } from "@/components/dashboard/field";
import { FormStatus } from "@/components/dashboard/form-status";
import { LocaleInput } from "@/components/dashboard/locale-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DEFAULT_TIME_ZONE } from "@/lib/time";
import { addSlot, removeSlot } from "@/server/actions/dashboard";
import { requireArtist } from "@/server/auth";
import { getDb } from "@/server/db";
import { listSlots, WEEKLY_RULE } from "@/server/services/schedule";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; error?: string }> };

export default async function AvailabilityPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const slots = await listSlots(getDb(), await requireArtist(locale), new Date());
  const t = await getTranslations("dashboard.availability");
  const day = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: DEFAULT_TIME_ZONE });
  const when = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: DEFAULT_TIME_ZONE });
  const time = new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone: DEFAULT_TIME_ZONE });

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="text-muted-foreground text-base">{t("lead")}</p>
      <FormStatus {...await searchParams} />
      {slots.length > 0 ? (
        <ul className="divide-y rounded-lg border">
          {slots.map((slot) => (
            <li key={slot.id} className="flex items-center justify-between gap-2 p-3">
              <span className="text-base">
                {slot.recurringRule === WEEKLY_RULE
                  ? t("weeklySlot", { day: day.format(slot.startsAt), from: time.format(slot.startsAt), to: time.format(slot.endsAt) })
                  : t("oneOffSlot", { from: when.format(slot.startsAt), to: time.format(slot.endsAt) })}
              </span>
              <form action={removeSlot}>
                <LocaleInput locale={locale} />
                <input type="hidden" name="id" value={slot.id} />
                <Button type="submit" variant="ghost">
                  {t("delete")}
                </Button>
              </form>
            </li>
          ))}
        </ul>
      ) : null}
      <form action={addSlot} className="space-y-4 rounded-lg border p-4">
        <h2 className="text-lg font-medium">{t("add")}</h2>
        <LocaleInput locale={locale} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="slot-starts" label={t("startsAt")}>
            <Input id="slot-starts" name="startsAt" type="datetime-local" required />
          </Field>
          <Field id="slot-ends" label={t("endsAt")}>
            <Input id="slot-ends" name="endsAt" type="datetime-local" required />
          </Field>
        </div>
        <CheckboxField id="slot-weekly" name="weekly" label={t("weekly")} />
        <Button type="submit">{t("addSubmit")}</Button>
      </form>
    </section>
  );
}
