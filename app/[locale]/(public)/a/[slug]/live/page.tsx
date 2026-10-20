import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";

import { LiveShow } from "@/components/live/live-show";
import { RequestSong } from "@/components/live/request-song";
import { ReviewForm } from "@/components/live/review-form";
import { TipCase } from "@/components/live/tip-case";
import { Link } from "@/lib/i18n/navigation";
import { isCurrency, type CurrencyCode } from "@/lib/domain/currency";
import { hasModule } from "@/lib/modules";
import { browserSupabaseUrl } from "@/lib/supabase/browser-url";
import { DEFAULT_TIME_ZONE } from "@/lib/time";
import { getDb } from "@/server/db";
import { getLivePageCached } from "@/server/services/listener";

// The listener's page (docs/01, docs/04): opened from the stage QR on a phone in a bar. HTML from
// the server with its data; small islands for the show, the case, a request and a review. No account,
// nothing to install.

type Props = { params: Promise<{ locale: string; slug: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const page = await getLivePageCached(slug, getDb());
  const t = await getTranslations({ locale, namespace: "live" });
  return page ? { title: t("metaTitle", { name: page.artist.displayName }) } : {};
}

export default async function LivePage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const page = await getLivePageCached(slug, getDb());
  if (!page) notFound();
  const t = await getTranslations("live");
  const all = await getMessages();
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
  const realtime = {
    url: browserSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "", (await headers()).get("host")),
    anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  };
  const when = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: DEFAULT_TIME_ZONE });

  const tipCase =
    hasModule(page.artist, "tips") && page.payoutMethods.length > 0 ? (
      <TipCase target={{ artistSlug: page.artist.slug }} methods={page.payoutMethods} rates={page.rates} locale={locale} siteKey={siteKey} />
    ) : null;

  const live = page.state?.status === "live" ? page.state : null;
  const localCurrency = (page.payoutMethods.find((m) => isCurrency(m.currency))?.currency ?? "USD") as CurrencyCode;
  const requestable = page.songs.filter((s) => s.requestable).map(({ id, title, minUsd }) => ({ id, title, minUsd }));
  const requestNode =
    live && hasModule(page.artist, "requests") && requestable.length > 0 ? (
      <RequestSong performanceId={live.performanceId} songs={requestable} local={localCurrency} canPay={page.payoutMethods.length > 0} rates={page.rates} locale={locale} siteKey={siteKey} />
    ) : null;
  const reviewNode = page.reviewShowId ? <ReviewForm performanceId={page.reviewShowId} siteKey={siteKey} /> : null;

  const invite = hasModule(page.artist, "events") ? (
    <Link href={`/a/${page.artist.slug}/event`} className="border-input flex min-h-12 items-center justify-center rounded-md border px-4 py-3 text-center text-base font-medium">
      {t("invite", { name: page.artist.displayName })}
    </Link>
  ) : null;

  return (
    <NextIntlClientProvider messages={{ live: all.live }}>
      <div className="space-y-8">
        {hasModule(page.artist, "artist_profile") ? (
          <Link href={`/a/${page.artist.slug}`} aria-label={t("about", { name: page.artist.displayName })} className="inline-flex min-h-11 items-center text-base font-medium underline underline-offset-4">
            {page.artist.displayName}
          </Link>
        ) : (
          <p className="text-base font-medium">{page.artist.displayName}</p>
        )}
        {page.state ? (
          <LiveShow initial={page.state} songs={page.songs.map(({ id, title, originalArtist }) => ({ id, title, originalArtist }))} realtime={realtime} siteKey={siteKey} request={requestNode} after={reviewNode}>
            {tipCase}
          </LiveShow>
        ) : (
          <>
            <section className="space-y-1">
              <h1 className="text-2xl font-semibold">{page.justEnded ? t("ended") : t("notPlaying")}</h1>
              {page.justEnded ? <p className="text-muted-foreground text-base">{tipCase ? t("endedHint") : t("endedThanks")}</p> : null}
              {page.nextShow ? (
                <p className="text-muted-foreground text-base">
                  {t("nextShow", { when: when.format(new Date(page.nextShow.startsAt)), venue: page.nextShow.venueName ?? t("noVenue") })}
                </p>
              ) : null}
            </section>
            {tipCase}
            {reviewNode}
          </>
        )}
        {invite}
      </div>
    </NextIntlClientProvider>
  );
}
