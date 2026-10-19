import { getTranslations, setRequestLocale } from "next-intl/server";

import { FormStatus } from "@/components/dashboard/form-status";
import { PayoutMethodsEditor } from "@/components/dashboard/payout-methods-editor";
import { addPayoutMethod, removePayoutMethod, savePayoutMethod, togglePayoutMethod } from "@/server/actions/dashboard";
import { requireArtist } from "@/server/auth";
import { getDb } from "@/server/db";
import { listPayoutMethods } from "@/server/services/payout-methods";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; error?: string }> };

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
      <PayoutMethodsEditor
        locale={locale}
        methods={methods}
        open={methods.length === 0 || Boolean(query.error)}
        actions={{ add: addPayoutMethod, save: savePayoutMethod, toggle: togglePayoutMethod, remove: removePayoutMethod }}
      />
    </section>
  );
}
