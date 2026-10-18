import { getTranslations, setRequestLocale } from "next-intl/server";

import { Field } from "@/components/dashboard/field";
import { FormStatus } from "@/components/dashboard/form-status";
import { LocaleInput } from "@/components/dashboard/locale-input";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { currencies } from "@/lib/domain/currency";
import { addPayoutMethod, removePayoutMethod, savePayoutMethod, togglePayoutMethod } from "@/server/actions/dashboard";
import { requireArtist } from "@/server/auth";
import { getDb } from "@/server/db";
import { listPayoutMethods } from "@/server/services/payout-methods";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; error?: string }> };

const TYPES = ["mp_link", "alias_cvu", "paypal", "other"] as const;

async function MethodFields({ prefix, values }: { prefix: string; values?: { type: string; label: string; value: string; currency: string } }) {
  const t = await getTranslations("dashboard.payouts");
  return (
    <>
      <Field id={`${prefix}-type`} label={t("type")}>
        <Select id={`${prefix}-type`} name="type" defaultValue={values?.type ?? "mp_link"}>
          {TYPES.map((type) => (
            <option key={type} value={type}>
              {t(`types.${type}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field id={`${prefix}-label`} label={t("label")} hint={t("labelHint")}>
        <Input id={`${prefix}-label`} name="label" defaultValue={values?.label ?? ""} required maxLength={80} />
      </Field>
      <Field id={`${prefix}-value`} label={t("value")} hint={t("valueHint")}>
        <Input id={`${prefix}-value`} name="value" defaultValue={values?.value ?? ""} required maxLength={300} />
      </Field>
      <Field id={`${prefix}-currency`} label={t("currency")}>
        <Select id={`${prefix}-currency`} name="currency" defaultValue={values?.currency ?? "ARS"}>
          {currencies.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </Select>
      </Field>
    </>
  );
}

export default async function PayoutsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const methods = await listPayoutMethods(getDb(), await requireArtist(locale));
  const t = await getTranslations("dashboard.payouts");

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="text-muted-foreground text-base">{t("lead")}</p>
      <FormStatus {...await searchParams} />
      <ul className="space-y-4">
        {methods.map((method) => (
          <li key={method.id} className="space-y-4 rounded-lg border p-4">
            <p className="text-base font-medium">
              {method.label} {method.enabled ? null : <span className="text-muted-foreground text-sm">{t("off")}</span>}
            </p>
            <form action={savePayoutMethod} className="space-y-4">
              <LocaleInput locale={locale} />
              <input type="hidden" name="id" value={method.id} />
              <MethodFields prefix={method.id} values={method} />
              <Button type="submit">{t("save")}</Button>
            </form>
            <div className="flex flex-wrap gap-2">
              <form action={togglePayoutMethod}>
                <LocaleInput locale={locale} />
                <input type="hidden" name="id" value={method.id} />
                <input type="hidden" name="enabled" value={method.enabled ? "false" : "true"} />
                <Button type="submit" variant="outline">
                  {method.enabled ? t("disable") : t("enable")}
                </Button>
              </form>
              <form action={removePayoutMethod}>
                <LocaleInput locale={locale} />
                <input type="hidden" name="id" value={method.id} />
                <Button type="submit" variant="ghost">
                  {t("delete")}
                </Button>
              </form>
            </div>
          </li>
        ))}
      </ul>
      <details className="rounded-lg border p-4" open={methods.length === 0}>
        <summary className="min-h-11 cursor-pointer text-lg font-medium">{t("add")}</summary>
        <form action={addPayoutMethod} className="mt-4 space-y-4">
          <LocaleInput locale={locale} />
          <MethodFields prefix="new" />
          <Button type="submit">{t("addSubmit")}</Button>
        </form>
      </details>
    </section>
  );
}
