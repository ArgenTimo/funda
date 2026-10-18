import { getTranslations, setRequestLocale } from "next-intl/server";

import { ActionForm } from "@/components/dashboard/action-form";
import { CheckboxField, Field } from "@/components/dashboard/field";
import { FormStatus } from "@/components/dashboard/form-status";
import { LocaleInput } from "@/components/dashboard/locale-input";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { currencies, isCurrency, toLocaleInputValue } from "@/lib/domain/currency";
import { saveRates } from "@/server/actions/dashboard";
import { requireArtist } from "@/server/auth";
import { getDb } from "@/server/db";
import { getArtist } from "@/server/services/profile";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; error?: string }> };

export default async function RatesPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const artist = await getArtist(getDb(), await requireArtist(locale));
  const t = await getTranslations("dashboard.rates");
  const rates = artist.rates;
  const currency = rates.currency && isCurrency(rates.currency) ? rates.currency : "USD";

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="text-muted-foreground text-base">{t("lead")}</p>
      <FormStatus {...await searchParams} />
      <ActionForm action={saveRates} className="space-y-5">
        <LocaleInput locale={locale} />
        <Field id="currency" label={t("currency")}>
          <Select id="currency" name="currency" defaultValue={currency}>
            {currencies.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="barGigMode" label={t("barGigMode")}>
          <Select id="barGigMode" name="barGigMode" defaultValue={rates.bar_gig_mode ?? "for_tips"}>
            {(["fixed", "for_tips", "free"] as const).map((mode) => (
              <option key={mode} value={mode}>
                {t(`modes.${mode}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="barGig" label={t("barGig")} hint={t("barGigHint")}>
          <Input id="barGig" name="barGig" inputMode="decimal" defaultValue={rates.bar_gig !== undefined ? toLocaleInputValue(rates.bar_gig, currency, locale) : ""} />
        </Field>
        <Field id="privateEventPerHour" label={t("privateEventPerHour")}>
          <Input
            id="privateEventPerHour"
            name="privateEventPerHour"
            inputMode="decimal"
            defaultValue={rates.private_event_per_hour !== undefined ? toLocaleInputValue(rates.private_event_per_hour, currency, locale) : ""}
          />
        </Field>
        <Field id="note" label={t("note")}>
          <Input id="note" name="note" defaultValue={rates.note ?? ""} maxLength={300} />
        </Field>
        <CheckboxField id="visibleToVenues" name="visibleToVenues" label={t("visibleToVenues")} defaultChecked={artist.visibleToVenues} />
        <p className="text-muted-foreground text-sm">{t("visibleToVenuesHint")}</p>
        <Button type="submit" className="w-full sm:w-auto">
          {t("save")}
        </Button>
      </ActionForm>
    </section>
  );
}
