import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";

import { LiveShow } from "@/components/live/live-show";
import { RequestSong } from "@/components/live/request-song";
import { ReviewForm } from "@/components/live/review-form";
import { TipCase } from "@/components/live/tip-case";
import { hasModule } from "@/lib/modules";
import { DEFAULT_TIME_ZONE } from "@/lib/time";
import { getDb } from "@/server/db";
import { getLivePageCached } from "@/server/services/listener";

// The listener's page (docs/01, docs/04): opened from the stage QR on a phone in a bar. HTML from
// the server with its data; two small islands (the show and the case). No account, nothing to install.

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
  const realtime = { url: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "", anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "" };
  const when = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: DEFAULT_TIME_ZONE });

  const tipCase =
    hasModule(page.artist, "tips") && page.payoutMethods.length > 0 ? (
      <TipCase artistSlug={page.artist.slug} methods={page.payoutMethods} rates={page.rates} locale={locale} siteKey={siteKey} />
    ) : null;

  const live = page.state?.status === "live" ? page.state : null;
  const requestable = page.songs.filter((s) => s.requestable).map(({ id, title, minUsd }) => ({ id, title, minUsd }));
  const extras = (
    <>
      {live && hasModule(page.artist, "requests") && requestable.length > 0 ? (
        <RequestSong performanceId={live.performanceId} songs={requestable} methods={page.payoutMethods} rates={page.rates} locale={locale} siteKey={siteKey} />
      ) : null}
      {page.reviewShowId ? <ReviewForm performanceId={page.reviewShowId} siteKey={siteKey} /> : null}
    </>
  );

  return (
    <NextIntlClientProvider messages={{ live: all.live }}>
      <div className="space-y-8">
        <p className="text-base font-medium">{page.artist.displayName}</p>
        {page.state ? (
          <LiveShow initial={page.state} songs={page.songs.map(({ id, title, originalArtist }) => ({ id, title, originalArtist }))} realtime={realtime} siteKey={siteKey} after={extras}>
            {tipCase}
          </LiveShow>
        ) : (
          <>
            <section className="space-y-1">
              <h1 className="text-2xl font-semibold">{page.justEnded ? t("ended") : t("notPlaying")}</h1>
              {page.justEnded ? <p className="text-muted-foreground text-base">{t("endedHint")}</p> : null}
              {page.nextShow ? (
                <p className="text-muted-foreground text-base">
                  {t("nextShow", { when: when.format(new Date(page.nextShow.startsAt)), venue: page.nextShow.venueName ?? t("noVenue") })}
                </p>
              ) : null}
            </section>
            {tipCase}
            {extras}
          </>
        )}
      </div>
    </NextIntlClientProvider>
  );
}
