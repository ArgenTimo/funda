import { getTranslations, setRequestLocale } from "next-intl/server";

import { ActionForm } from "@/components/dashboard/action-form";
import { Field } from "@/components/dashboard/field";
import { FormStatus } from "@/components/dashboard/form-status";
import { LocaleInput } from "@/components/dashboard/locale-input";
import { SettlementCard } from "@/components/dashboard/settlement-card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { confirmSettlementAction, disputeSettlementAction } from "@/server/actions/dashboard";
import { requireArtist } from "@/server/auth";
import { getDb } from "@/server/db";
import { listArtistSettlements } from "@/server/services/settlements";

// Shows played "through the venue" (docs/05): what each venue owes, and the artist's answer once the
// venue says it paid out.

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; error?: string }> };

export default async function SettlementsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const items = await listArtistSettlements(getDb(), await requireArtist(locale));
  const t = await getTranslations("dashboard.settlements");
  const query = await searchParams;

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="text-muted-foreground text-base">{t("lead")}</p>
      <FormStatus {...query} />
      {items.length === 0 ? <p className="text-base">{t("empty")}</p> : null}
      <ul className="space-y-3">
        {items.map((item) => (
          <SettlementCard key={item.id} item={item} locale={locale} side="artist">
            {item.status === "paid_out" || item.status === "disputed" ? (
              <form action={confirmSettlementAction}>
                <LocaleInput locale={locale} />
                <input type="hidden" name="id" value={item.id} />
                <Button type="submit">{t("confirm")}</Button>
              </form>
            ) : null}
            {item.status === "open" || item.status === "paid_out" ? (
              <details>
                <summary className="min-h-11 cursor-pointer py-2.5 text-base">{t("dispute")}</summary>
                <ActionForm action={disputeSettlementAction} className="mt-2 space-y-3">
                  <LocaleInput locale={locale} />
                  <input type="hidden" name="id" value={item.id} />
                  <Field id={`note-${item.id}`} label={t("disputeNote")} hint={t("disputeHint")}>
                    <Textarea id={`note-${item.id}`} name="disputeNote" required maxLength={500} rows={3} />
                  </Field>
                  <Button type="submit" variant="outline">
                    {t("disputeSubmit")}
                  </Button>
                </ActionForm>
              </details>
            ) : null}
          </SettlementCard>
        ))}
      </ul>
    </section>
  );
}
