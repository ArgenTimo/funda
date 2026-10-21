import { headers } from "next/headers";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { ConfirmButton } from "@/components/dashboard/confirm-button";
import { QrCard } from "@/components/dashboard/qr-card";
import { FormStatus } from "@/components/dashboard/form-status";
import { LocaleInput } from "@/components/dashboard/locale-input";
import { money } from "@/components/dashboard/settlement-card";
import { Button } from "@/components/ui/button";
import { isLoopback, qrOrigin } from "@/lib/http/origin";
import { Link } from "@/lib/i18n/navigation";
import { hasModule } from "@/lib/modules";
import { DEFAULT_TIME_ZONE } from "@/lib/time";
import { answerStaffTipAction, setStaffTipPageAction } from "@/server/actions/venue";
import { requireVenue } from "@/server/auth";
import { getDb } from "@/server/db";
import { listPayoutMethods } from "@/server/services/payout-methods";
import { venueTipShortLink } from "@/server/services/short-links";
import { listStaffTips, type StaffTip } from "@/server/services/venue-tips";

// The venue's own tips (docs/05 "Venue's own tips"): open or close the tip page, check what listeners
// say they sent for the staff, and see what arrived in the last 30 days.

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; error?: string }> };

const SEP = " · ";

export default async function VenueTipsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const actor = await requireVenue(locale);
  const db = getDb();
  const [tips, methods] = await Promise.all([listStaffTips(db, actor, new Date()), listPayoutMethods(db, actor)]);
  const t = await getTranslations("venue.tips");
  const tq = await getTranslations("dashboard.qr");
  const query = await searchParams;
  const on = hasModule(actor, "venue_tips");
  // The stand's QR exists only while the page is open; the code itself is made once and kept.
  const [code, origin] = on ? await Promise.all([venueTipShortLink(db, actor), headers().then(qrOrigin)]) : [null, null];
  const stamp = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: DEFAULT_TIME_ZONE });
  const path = `/v/${actor.venueSlug}/tip`;

  const details = (item: StaffTip) => (
    <>
      <p className="text-base">
        {stamp.format(item.at)}
        {/* What the guest picked, when it was not the account's currency: the bank shows the converted sum. */}
        {item.amount > 0 && item.currency !== item.localCurrency ? `${SEP}${t("picked", { amount: money(item.amount, item.currency, locale) })}` : null}
      </p>
      {item.comment ? <p className="border-s-4 ps-3 text-base break-words">{item.comment}</p> : null}
      {item.contact ? <p className="text-base break-words">{t("contact", { contact: item.contact })}</p> : null}
    </>
  );

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <FormStatus {...query} />

      <section className="space-y-3 rounded-lg border p-4">
        <p className="text-base font-medium">{on ? t("pageOn") : t("pageOff")}</p>
        <p className="text-muted-foreground text-base">{t("pageLead")}</p>
        {on ? (
          <Link href={path} className="inline-flex min-h-11 items-center text-base font-medium break-all underline underline-offset-4">
            {t("openPage")}
          </Link>
        ) : null}
        {on && methods.every((m) => !m.enabled) ? (
          <p className="text-base">
            {t("noPayout")}{" "}
            <Link href="/venue/payouts" className="font-medium underline underline-offset-4">
              {t("addPayout")}
            </Link>
          </p>
        ) : null}
        {code && origin ? (
          <>
            {isLoopback(origin) ? <p className="border-s-4 border-amber-500 ps-3 text-base">{tq("localOnly")}</p> : null}
            <ul>
              <QrCard url={`${origin}/q/${code}`} title={t("qrTitle")} hint={t("qrHint")} fileName={`${actor.venueSlug}-tips`} />
            </ul>
          </>
        ) : null}
        <form action={setStaffTipPageAction}>
          <LocaleInput locale={locale} />
          <input type="hidden" name="on" value={on ? "false" : "true"} />
          <Button type="submit" variant={on ? "outline" : "default"}>
            {on ? t("turnOff") : t("turnOn")}
          </Button>
        </form>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">{t("toCheck")}</h2>
        <p className="text-muted-foreground text-base">{t("toCheckLead")}</p>
        {tips.toCheck.length === 0 ? <p className="text-base">{t("toCheckEmpty")}</p> : null}
        <ul className="space-y-3">
          {tips.toCheck.map((item) => {
            const amount = money(item.amountLocal, item.localCurrency, locale);
            return (
              <li key={item.id} className="space-y-2 rounded-lg border p-4" data-staff-tip={item.id}>
                <p className="text-xl font-semibold">{amount}</p>
                {details(item)}
                <div className="flex flex-wrap gap-2">
                  <form action={answerStaffTipAction}>
                    <LocaleInput locale={locale} />
                    <input type="hidden" name="id" value={item.id} />
                    <Button type="submit" aria-label={`${t("arrived")}${SEP}${amount}`}>
                      {t("arrived")}
                    </Button>
                  </form>
                  <form action={answerStaffTipAction}>
                    <LocaleInput locale={locale} />
                    <input type="hidden" name="id" value={item.id} />
                    <input type="hidden" name="to" value="rejected" />
                    <ConfirmButton label={t("notArrived")} confirmLabel={t("notArrivedConfirm")} ariaLabel={`${t("notArrived")}${SEP}${amount}`} confirmAriaLabel={`${t("notArrivedConfirm")}${SEP}${amount}`} />
                  </form>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">{t("recent")}</h2>
        {tips.totals.length > 0 ? (
          <p className="text-2xl font-semibold" data-staff-total>
            {t("total", { total: tips.totals.map((total) => money(total.total, total.currency, locale)).join(SEP) })}
          </p>
        ) : null}
        {tips.recent.length === 0 ? <p className="text-base">{t("recentEmpty")}</p> : null}
        <ul className="space-y-3">
          {tips.recent.map((item) => (
            <li key={item.id} className="space-y-1 rounded-lg border p-4">
              <p className="text-base font-medium">{item.amount > 0 ? money(item.amountLocal, item.localCurrency, locale) : t("message")}</p>
              {details(item)}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
