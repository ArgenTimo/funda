import { getTranslations, setRequestLocale } from "next-intl/server";

import { ActionForm } from "@/components/dashboard/action-form";
import { ConfirmButton } from "@/components/dashboard/confirm-button";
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

type MethodValues = { type: string; label: string; value: string; holderName: string | null; currency: string };

async function MethodFields({ prefix, values }: { prefix: string; values?: MethodValues }) {
  const t = await getTranslations("dashboard.payouts");
  return (
    <>
      <Field id={`${prefix}-type`} label={t("type")}>
        <Select id={`${prefix}-type`} name="type" defaultValue={values?.type ?? "alias_cvu"}>
          {TYPES.map((type) => (
            <option key={type} value={type}>
              {t(`types.${type}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field id={`${prefix}-value`} label={t("value")} hint={t("valueHint")}>
        <Input id={`${prefix}-value`} name="value" defaultValue={values?.value ?? ""} required maxLength={300} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      </Field>
      <Field id={`${prefix}-holderName`} label={t("holderName")} hint={t("holderNameHint")}>
        <Input id={`${prefix}-holderName`} name="holderName" defaultValue={values?.holderName ?? ""} maxLength={80} autoComplete="off" />
      </Field>
      <Field id={`${prefix}-label`} label={t("label")} hint={t("labelHint")}>
        <Input id={`${prefix}-label`} name="label" defaultValue={values?.label ?? ""} maxLength={80} />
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
  const query = await searchParams;

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="text-muted-foreground text-base">{t("lead")}</p>
      <FormStatus {...query} />
      <details className="rounded-lg border p-4" open={methods.length === 0 || Boolean(query.error)}>
        <summary className="min-h-11 cursor-pointer text-lg font-medium">{t("add")}</summary>
        <ActionForm action={addPayoutMethod} className="mt-4 space-y-4">
          <LocaleInput locale={locale} />
          <MethodFields prefix="new" />
          <Button type="submit">{t("addSubmit")}</Button>
        </ActionForm>
      </details>
      <ul className="space-y-3">
        {methods.map((method) => {
          const name = method.label || t(`types.${method.type}`);
          return (
            <li key={method.id} className="rounded-lg border">
              <div className="space-y-3 p-4">
                <div>
                  <p className="text-base font-medium">
                    {name} {method.enabled ? null : <span className="text-muted-foreground text-sm">{t("off")}</span>}
                  </p>
                  <p className="text-muted-foreground text-sm break-all">{method.holderName ? `${method.value} · ${method.holderName}` : method.value}</p>
                </div>
                <form action={togglePayoutMethod}>
                  <LocaleInput locale={locale} />
                  <input type="hidden" name="id" value={method.id} />
                  <input type="hidden" name="enabled" value={method.enabled ? "false" : "true"} />
                  <Button type="submit" variant="outline" aria-label={t(method.enabled ? "disableLabel" : "enableLabel", { label: name })}>
                    {method.enabled ? t("disable") : t("enable")}
                  </Button>
                </form>
              </div>
              <details className="border-t px-4 pb-4">
                <summary className="min-h-11 cursor-pointer py-2.5 text-base">{t("editLabel", { label: name })}</summary>
                <ActionForm action={savePayoutMethod} className="mt-2 space-y-4">
                  <LocaleInput locale={locale} />
                  <input type="hidden" name="id" value={method.id} />
                  <MethodFields prefix={method.id} values={method} />
                  <Button type="submit">{t("save")}</Button>
                </ActionForm>
                <form action={removePayoutMethod} className="mt-3">
                  <LocaleInput locale={locale} />
                  <input type="hidden" name="id" value={method.id} />
                  <ConfirmButton
                    label={t("delete")}
                    confirmLabel={t("deleteConfirm")}
                    ariaLabel={t("deleteLabel", { label: name })}
                    confirmAriaLabel={t("deleteConfirmLabel", { label: name })}
                  />
                </form>
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
