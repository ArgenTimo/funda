import { getTranslations, setRequestLocale } from "next-intl/server";

import { FormStatus } from "@/components/dashboard/form-status";
import { PayoutMethodsEditor } from "@/components/dashboard/payout-methods-editor";
import { addVenuePayoutMethod, removeVenuePayoutMethod, saveVenuePayoutMethod, toggleVenuePayoutMethod } from "@/server/actions/venue";
import { requireVenue } from "@/server/auth";
import { getDb } from "@/server/db";
import { listPayoutMethods } from "@/server/services/payout-methods";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; error?: string }> };

// The venue's own details: listeners at a show "through the venue" send the artist's money here.
export default async function VenuePayoutsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const methods = await listPayoutMethods(getDb(), await requireVenue(locale));
  const t = await getTranslations("venue.payouts");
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
        actions={{ add: addVenuePayoutMethod, save: saveVenuePayoutMethod, toggle: toggleVenuePayoutMethod, remove: removeVenuePayoutMethod }}
      />
    </section>
  );
}
