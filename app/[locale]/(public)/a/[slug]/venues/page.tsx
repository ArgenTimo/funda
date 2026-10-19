import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";

import { BookingForm } from "@/components/booking/booking-form";
import { ArtistPhoto } from "@/components/profile/artist-photo";
import { Reviews } from "@/components/profile/reviews";
import { formatMoney, isCurrency } from "@/lib/domain/currency";
import { rateNeedsAmount, type RateItem } from "@/lib/domain/rates";
import { Link } from "@/lib/i18n/navigation";
import { getDb } from "@/server/db";
import { getBookingPageCached } from "@/server/services/booking";

// The booking page for bars (docs/01 "Venue — booking page"): opened from the venue business card QR,
// it has to convince a bar owner in 30 seconds. Server HTML; one island for the free dates and the
// request form. Rates appear only when the artist chose to show them to bars (docs/08).

type Props = { params: Promise<{ locale: string; slug: string }> };

export const dynamic = "force-dynamic";

const SEP = " · ";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const page = await getBookingPageCached(slug, getDb());
  if (!page) return {};
  const t = await getTranslations({ locale, namespace: "booking" });
  return { title: t("metaTitle", { name: page.artist.displayName }), description: page.artist.tagline ?? undefined };
}

export default async function BookingPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const page = await getBookingPageCached(slug, getDb());
  if (!page) notFound();
  const t = await getTranslations("booking");
  const all = await getMessages();
  const { artist, rates } = page;
  // rateLines() keeps a priced line only with a usable amount and currency.
  const rateText = (item: RateItem) =>
    item.amount !== undefined && item.currency && isCurrency(item.currency) && rateNeedsAmount(item.kind)
      ? t(`rateLine.${item.kind}`, { amount: formatMoney(item.amount, item.currency, locale) })
      : t(`rateLine.${item.kind}`, { amount: "" });

  return (
    <div className="space-y-10">
      <header className="space-y-4">
        {artist.photoUrl ? <ArtistPhoto url={artist.photoUrl} name={artist.displayName} /> : null}
        <div className="space-y-1">
          <p className="text-muted-foreground text-base">{t("lead")}</p>
          <h1 className="text-3xl font-semibold tracking-tight">
            {page.profile ? (
              <Link href={`/a/${artist.slug}`} className="underline-offset-4 hover:underline">
                {artist.displayName}
              </Link>
            ) : (
              artist.displayName
            )}
          </h1>
          {artist.tagline ? <p className="text-lg">{artist.tagline}</p> : null}
        </div>
        {artist.videoUrl ? (
          <a href={artist.videoUrl} target="_blank" rel="noopener noreferrer" className="bg-primary text-primary-foreground flex min-h-12 items-center justify-center rounded-md px-4 text-lg font-semibold">
            {t("video")}
          </a>
        ) : null}
      </header>

      {page.songs.length > 0 ? (
        <section className="space-y-3" aria-labelledby="songs">
          <h2 id="songs" className="text-xl font-semibold">{t("songs")}</h2>
          <ul className="space-y-1">
            {page.songs.map((s) => (
              <li key={s.id} className="text-base">
                <span className="font-medium">{s.title}</span>
                {s.originalArtist ? <span className="text-muted-foreground">{SEP + s.originalArtist}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {artist.termsText ? (
        <section className="space-y-2" aria-labelledby="terms">
          <h2 id="terms" className="text-xl font-semibold">{t("terms")}</h2>
          <p className="text-base leading-relaxed whitespace-pre-line">{artist.termsText}</p>
        </section>
      ) : null}

      {rates ? (
        <section className="space-y-3" aria-labelledby="rates">
          <h2 id="rates" className="text-xl font-semibold">{t("rates")}</h2>
          {rates.items.length > 0 ? (
            <ul className="divide-y">
              {rates.items.map((item) => (
                <li key={item.id} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
                  <span className="text-base font-medium">{item.label}</span>
                  <span className="text-base">{rateText(item)}</span>
                  {item.note ? <span className="text-muted-foreground w-full text-base">{item.note}</span> : null}
                </li>
              ))}
            </ul>
          ) : null}
          {rates.note ? <p className="text-muted-foreground text-base">{rates.note}</p> : null}
        </section>
      ) : null}

      <NextIntlClientProvider messages={{ booking: all.booking }}>
        <BookingForm artistSlug={artist.slug} slots={page.slots} locale={locale} siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? ""} />
      </NextIntlClientProvider>

      {page.events ? (
        <Link href={`/a/${artist.slug}/event`} className="inline-flex min-h-11 items-center text-base font-medium underline underline-offset-4">
          {t("eventLink")}
        </Link>
      ) : null}

      <Reviews reviews={page.reviews} />
    </div>
  );
}
