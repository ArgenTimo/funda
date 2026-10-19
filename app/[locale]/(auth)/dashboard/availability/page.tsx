import { getTranslations, setRequestLocale } from "next-intl/server";

import { ActionForm } from "@/components/dashboard/action-form";
import { ConfirmButton } from "@/components/dashboard/confirm-button";
import { Field } from "@/components/dashboard/field";
import { FormStatus } from "@/components/dashboard/form-status";
import { LocaleInput } from "@/components/dashboard/locale-input";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { DEFAULT_TIME_ZONE } from "@/lib/time";
import { addSlot, removeSlot } from "@/server/actions/dashboard";
import { requireArtist } from "@/server/auth";
import { getDb } from "@/server/db";
import { listSlots, WEEKLY_RULE } from "@/server/services/schedule";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; error?: string }> };

/** Weekday names in the page's language, Monday first (ISO 1–7), from a fixed Monday. */
function weekdayNames(locale: string): string[] {
  const format = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" });
  return Array.from({ length: 7 }, (_, i) => format.format(new Date(Date.UTC(2026, 9, 19 + i))));
}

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
          {slots.map((slot) => {
            const text =
              slot.recurringRule === WEEKLY_RULE
                ? t("weeklySlot", { day: day.format(slot.startsAt), from: time.format(slot.startsAt), to: time.format(slot.endsAt) })
                : t("oneOffSlot", { from: when.format(slot.startsAt), to: time.format(slot.endsAt) });
            return (
              <li key={slot.id} className="flex items-center justify-between gap-2 p-3">
                <span className="text-base">{text}</span>
                <form action={removeSlot}>
                  <LocaleInput locale={locale} />
                  <input type="hidden" name="id" value={slot.id} />
                  <ConfirmButton label={t("delete")} confirmLabel={t("deleteConfirm")} ariaLabel={t("deleteLabel", { slot: text })} confirmAriaLabel={t("deleteConfirmLabel", { slot: text })} />
                </form>
              </li>
            );
          })}
        </ul>
      ) : null}
      <ActionForm action={addSlot} className="space-y-4 rounded-lg border p-4">
        <h2 className="text-lg font-medium">{t("add")}</h2>
        <LocaleInput locale={locale} />
        <fieldset className="space-y-2">
          <legend className="text-base font-medium">{t("mode")}</legend>
          {(["weekly", "once"] as const).map((mode) => (
            <label key={mode} className="flex min-h-11 items-center gap-3 text-base">
              <input type="radio" name="mode" value={mode} defaultChecked={mode === "weekly"} className="size-5" />
              {t(`modes.${mode}`)}
            </label>
          ))}
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="slot-weekday" label={t("weekday")} hint={t("weekdayHint")}>
            <Select id="slot-weekday" name="weekday" defaultValue="5">
              {weekdayNames(locale).map((name, i) => (
                <option key={name} value={i + 1}>
                  {name}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="slot-date" label={t("date")} hint={t("dateHint")}>
            <Input id="slot-date" name="date" type="date" />
          </Field>
          <Field id="slot-from" label={t("from")}>
            <Input id="slot-from" name="from" type="time" required defaultValue="21:00" />
          </Field>
          <Field id="slot-to" label={t("to")} hint={t("toHint")}>
            <Input id="slot-to" name="to" type="time" required defaultValue="00:00" />
          </Field>
        </div>
        <Button type="submit">{t("addSubmit")}</Button>
      </ActionForm>
    </section>
  );
}
