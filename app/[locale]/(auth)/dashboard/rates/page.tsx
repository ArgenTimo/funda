import { ArrowDown, ArrowUp } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { ActionForm } from "@/components/dashboard/action-form";
import { ConfirmButton } from "@/components/dashboard/confirm-button";
import { CheckboxField, Field } from "@/components/dashboard/field";
import { FormStatus } from "@/components/dashboard/form-status";
import { LocaleInput } from "@/components/dashboard/locale-input";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { currencies, formatMoney, isCurrency, toLocaleInputValue } from "@/lib/domain/currency";
import { MAX_RATE_ITEMS, rateKinds, type RateItem } from "@/lib/domain/rates";
import { addRateAction, moveRateAction, removeRate, saveRate, saveRateSharing } from "@/server/actions/dashboard";
import { requireArtist } from "@/server/auth";
import { getDb } from "@/server/db";
import { getArtist } from "@/server/services/profile";
import { rateItems } from "@/server/services/rates";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; error?: string }> };

async function RateFields({ prefix, item, locale, fallbackCurrency }: { prefix: string; item?: RateItem; locale: string; fallbackCurrency: string }) {
  const t = await getTranslations("dashboard.rates");
  const currency = item?.currency && isCurrency(item.currency) ? item.currency : fallbackCurrency;
  const amount = item?.amount !== undefined && isCurrency(currency) ? toLocaleInputValue(item.amount, currency, locale) : "";
  return (
    <>
      <Field id={`${prefix}-label`} label={t("label")} hint={t("labelHint")}>
        <Input id={`${prefix}-label`} name="label" defaultValue={item?.label ?? ""} required maxLength={60} />
      </Field>
      <Field id={`${prefix}-kind`} label={t("kind")}>
        <Select id={`${prefix}-kind`} name="kind" defaultValue={item?.kind ?? "fixed"}>
          {rateKinds.map((kind) => (
            <option key={kind} value={kind}>
              {t(`kinds.${kind}`)}
            </option>
          ))}
        </Select>
      </Field>
      <div className="flex gap-3">
        <div className="min-w-0 flex-1">
          <Field id={`${prefix}-amount`} label={t("amount")} hint={t("amountHint")}>
            <Input id={`${prefix}-amount`} name="amount" inputMode="decimal" defaultValue={amount} />
          </Field>
        </div>
        <div className="w-28">
          <Field id={`${prefix}-currency`} label={t("currency")}>
            <Select id={`${prefix}-currency`} name="currency" defaultValue={currency}>
              {currencies.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </div>
      <Field id={`${prefix}-note`} label={t("itemNote")}>
        <Input id={`${prefix}-note`} name="note" defaultValue={item?.note ?? ""} maxLength={200} />
      </Field>
    </>
  );
}

function MoveButton({ locale, id, direction, label, disabled }: { locale: string; id: string; direction: "up" | "down"; label: string; disabled: boolean }) {
  return (
    <form action={moveRateAction}>
      <LocaleInput locale={locale} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="direction" value={direction} />
      <Button type="submit" variant="ghost" size="icon" disabled={disabled} aria-label={label} title={label}>
        {direction === "up" ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />}
      </Button>
    </form>
  );
}

export default async function RatesPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const artist = await getArtist(getDb(), await requireArtist(locale));
  const t = await getTranslations("dashboard.rates");
  const query = await searchParams;
  const items = rateItems(artist.rates);
  const lastCurrency = items.findLast((item) => item.currency)?.currency ?? (locale === "es" ? "ARS" : "USD");

  const summary = (item: RateItem) =>
    item.amount !== undefined && item.currency && isCurrency(item.currency)
      ? t(`amountLine.${item.kind}`, { amount: formatMoney(item.amount, item.currency, locale) })
      : t(`kinds.${item.kind}`);

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="text-muted-foreground text-base">{t("lead")}</p>
      <FormStatus {...query} />

      {items.length < MAX_RATE_ITEMS ? (
        <details className="rounded-lg border p-4" open={items.length === 0 || Boolean(query.error)}>
          <summary className="min-h-11 cursor-pointer text-lg font-medium">{t("add")}</summary>
          <ActionForm action={addRateAction} className="mt-4 space-y-4">
            <LocaleInput locale={locale} />
            <RateFields prefix="new" locale={locale} fallbackCurrency={lastCurrency} />
            <Button type="submit" className="w-full sm:w-auto">
              {t("addSubmit")}
            </Button>
          </ActionForm>
        </details>
      ) : null}

      {items.length > 0 ? (
        <ol className="space-y-3">
          {items.map((item, i) => (
            <li key={item.id} className="rounded-lg border">
              <div className="flex items-center gap-1 py-1 ps-3 pe-1">
                <div className="min-w-0 flex-1 py-1.5">
                  <span className="block text-base font-medium">{item.label}</span>
                  <span className="text-muted-foreground block text-sm">{summary(item)}</span>
                </div>
                <MoveButton locale={locale} id={item.id} direction="up" label={t("moveUp", { label: item.label })} disabled={i === 0} />
                <MoveButton locale={locale} id={item.id} direction="down" label={t("moveDown", { label: item.label })} disabled={i === items.length - 1} />
              </div>
              <details className="border-t px-3 pb-3">
                <summary className="min-h-11 cursor-pointer py-2.5 text-base">{t("editLabel", { label: item.label })}</summary>
                <ActionForm action={saveRate} className="mt-2 space-y-4">
                  <LocaleInput locale={locale} />
                  <input type="hidden" name="id" value={item.id} />
                  <RateFields prefix={item.id} item={item} locale={locale} fallbackCurrency={lastCurrency} />
                  <Button type="submit">{t("save")}</Button>
                </ActionForm>
                <form action={removeRate} className="mt-3">
                  <LocaleInput locale={locale} />
                  <input type="hidden" name="id" value={item.id} />
                  <ConfirmButton
                    label={t("delete")}
                    confirmLabel={t("deleteConfirm")}
                    ariaLabel={t("deleteLabel", { label: item.label })}
                    confirmAriaLabel={t("deleteConfirmLabel", { label: item.label })}
                  />
                </form>
              </details>
            </li>
          ))}
        </ol>
      ) : null}

      <ActionForm action={saveRateSharing} className="space-y-4 rounded-lg border p-4">
        <LocaleInput locale={locale} />
        <Field id="note" label={t("note")} hint={t("noteHint")}>
          <Input id="note" name="note" defaultValue={artist.rates.note ?? ""} maxLength={300} />
        </Field>
        <CheckboxField id="visibleToVenues" name="visibleToVenues" label={t("visibleToVenues")} defaultChecked={artist.visibleToVenues} />
        <p className="text-muted-foreground text-sm">{t("visibleToVenuesHint")}</p>
        <Button type="submit" className="w-full sm:w-auto">
          {t("saveSharing")}
        </Button>
      </ActionForm>
    </section>
  );
}
