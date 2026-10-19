import { getTranslations, setRequestLocale } from "next-intl/server";

import { ConfirmButton } from "@/components/dashboard/confirm-button";
import { FormStatus } from "@/components/dashboard/form-status";
import { LocaleInput } from "@/components/dashboard/locale-input";
import { money, SettlementCard } from "@/components/dashboard/settlement-card";
import { Button } from "@/components/ui/button";
import { Link } from "@/lib/i18n/navigation";
import { DEFAULT_TIME_ZONE } from "@/lib/time";
import { confirmVenueClaim, markPaidOutAction } from "@/server/actions/venue";
import { requireVenue } from "@/server/auth";
import { getDb } from "@/server/db";
import { listPayoutMethods } from "@/server/services/payout-methods";
import { listVenueClaims, listVenueSettlements } from "@/server/services/settlements";

// The venue's home (docs/05 "Venue payout mode and settlement"): money listeners say they sent to the
// venue for an artist, to check against the account; then what the venue owes each artist in cash.

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; error?: string }> };

const SEP = " · ";

export default async function VenueHomePage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const actor = await requireVenue(locale);
  const db = getDb();
  const [claims, settlements, methods] = await Promise.all([listVenueClaims(db, actor), listVenueSettlements(db, actor), listPayoutMethods(db, actor)]);
  const t = await getTranslations("venue.home");
  const ts = await getTranslations("dashboard.settlements");
  const query = await searchParams;
  const stamp = new Intl.DateTimeFormat(locale, { weekday: "long", hour: "numeric", minute: "2-digit", timeZone: DEFAULT_TIME_ZONE });

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <FormStatus {...query} />
      {methods.every((m) => !m.enabled) ? (
        <p className="rounded-lg border p-4 text-base">
          {t("noPayout")}{" "}
          <Link href="/venue/payouts" className="font-medium underline underline-offset-4">
            {t("addPayout")}
          </Link>
        </p>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">{t("claims")}</h2>
        <p className="text-muted-foreground text-base">{t("claimsLead")}</p>
        {claims.length === 0 ? <p className="text-base">{t("claimsEmpty")}</p> : null}
        <ul className="space-y-3">
          {claims.map((claim) => {
            const amount = money(claim.amountLocal, claim.localCurrency, locale);
            const label = `${claim.artistName}${SEP}${amount}`;
            return (
              <li key={claim.id} className="space-y-2 rounded-lg border p-4" data-claim={claim.id}>
                <p className="text-xl font-semibold">{amount}</p>
                <p className="text-base">
                  {t(`claimKind.${claim.kind}`, { artist: claim.artistName, song: claim.songTitle ?? "" })}
                  {SEP}
                  {stamp.format(claim.at)}
                </p>
                {claim.comment ? <p className="text-muted-foreground text-base break-words">{claim.comment}</p> : null}
                <div className="flex flex-wrap gap-2">
                  <form action={confirmVenueClaim}>
                    <LocaleInput locale={locale} />
                    <input type="hidden" name="kind" value={claim.kind} />
                    <input type="hidden" name="id" value={claim.id} />
                    <Button type="submit" aria-label={`${t("arrived")}${SEP}${label}`}>
                      {t("arrived")}
                    </Button>
                  </form>
                  {claim.kind === "tip" ? (
                    <form action={confirmVenueClaim}>
                      <LocaleInput locale={locale} />
                      <input type="hidden" name="kind" value="tip" />
                      <input type="hidden" name="to" value="rejected" />
                      <input type="hidden" name="id" value={claim.id} />
                      <ConfirmButton label={t("notArrived")} confirmLabel={t("notArrivedConfirm")} ariaLabel={`${t("notArrived")}${SEP}${label}`} confirmAriaLabel={`${t("notArrivedConfirm")}${SEP}${label}`} />
                    </form>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">{t("settlements")}</h2>
        {settlements.length === 0 ? <p className="text-base">{t("settlementsEmpty")}</p> : null}
        <ul className="space-y-3">
          {settlements.map((item) => (
            <SettlementCard key={item.id} item={item} locale={locale} side="venue">
              {item.status === "open" || item.status === "disputed" ? (
                <form action={markPaidOutAction}>
                  <LocaleInput locale={locale} />
                  <input type="hidden" name="id" value={item.id} />
                  <Button type="submit" aria-label={`${ts("markPaidOut")}${SEP}${item.artistName}${SEP}${money(item.total, item.currency, locale)}`}>
                    {ts("markPaidOut")}
                  </Button>
                </form>
              ) : null}
            </SettlementCard>
          ))}
        </ul>
      </section>
    </div>
  );
}
