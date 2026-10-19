import { getTranslations } from "next-intl/server";

import { formatMoney, isCurrency } from "@/lib/domain/currency";
import { DEFAULT_TIME_ZONE } from "@/lib/time";
import type { SettlementView } from "@/server/services/settlements";

// One settlement as both sides see it (docs/05): who owes whom for which night, the total, where it
// stands, and every amount behind the total. `children` holds the buttons of the side looking at it.

const SEP = " · ";

export function money(minor: number, currency: string, locale: string): string {
  return isCurrency(currency) ? formatMoney(minor, currency, locale) : `${minor} ${currency}`;
}

export async function SettlementCard({ item, locale, side, children }: { item: SettlementView; locale: string; side: "artist" | "venue"; children?: React.ReactNode }) {
  const t = await getTranslations("dashboard.settlements");
  // With the start time: two shows at one bar on one night must read apart.
  const day = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: DEFAULT_TIME_ZONE });
  const time = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: DEFAULT_TIME_ZONE });
  const stamp = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: DEFAULT_TIME_ZONE });
  const other = side === "artist" ? item.venueName : item.artistName;
  const total = money(item.total, item.currency, locale);

  return (
    <li className="space-y-3 rounded-lg border p-4" data-settlement={item.id}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-base font-medium">
          {other}
          {SEP}
          {day.format(item.show.startsAt)}
        </p>
        <span className={`rounded-full px-2 py-0.5 text-base font-medium ${item.status === "confirmed" ? "bg-secondary" : "bg-primary text-primary-foreground"}`}>
          {t(`status.${item.status}`)}
        </span>
      </div>
      <p className="text-2xl font-semibold">{t(side === "artist" ? "owedToYou" : "owedByYou", { total })}</p>
      <p className="text-muted-foreground text-base">{t(`explain.${side}.${item.status}`)}</p>
      {item.paidOutAt ? <p className="text-base">{t("paidOutAt", { when: stamp.format(item.paidOutAt) })}</p> : null}
      {item.artistConfirmedAt ? <p className="text-base">{t("confirmedAt", { when: stamp.format(item.artistConfirmedAt) })}</p> : null}
      {item.note ? (
        <p className="border-s-4 ps-3 text-base break-words">
          {t("note")}
          {SEP}
          {item.note}
        </p>
      ) : null}
      <details>
        <summary className="min-h-11 cursor-pointer py-2.5 text-base">{t("ledger", { count: item.ledger.length })}</summary>
        <ul className="space-y-1">
          {item.ledger.map((entry) => (
            <li key={entry.id} className="flex flex-wrap justify-between gap-2 text-base">
              <span>
                {time.format(entry.at)}
                {SEP}
                {t(`kind.${entry.kind}`)}
              </span>
              <span>
                {money(entry.amountLocal, item.currency, locale)}
                {entry.currency !== item.currency ? ` (${money(entry.amount, entry.currency, locale)})` : null}
              </span>
            </li>
          ))}
        </ul>
      </details>
      {children}
    </li>
  );
}
