import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { cache } from "react";

import { TipCase } from "@/components/live/tip-case";
import { getDb } from "@/server/db";
import { getVenueTipPage } from "@/server/services/venue-tips";

// The venue's own tip page (docs/04, docs/05 "Venue's own tips"): opened from the stand by the bar
// or the register, for the staff. No artist, no show, no account; the venue admin confirms.

type Props = { params: Promise<{ locale: string; slug: string }> };

export const dynamic = "force-dynamic";

const load = cache((slug: string) => getVenueTipPage(getDb(), slug, new Date()));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const page = await load(slug);
  const t = await getTranslations({ locale, namespace: "venueTip" });
  return page ? { title: t("metaTitle", { name: page.venue.name }) } : {};
}

export default async function VenueTipPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const page = await load(slug);
  if (!page) notFound();
  const t = await getTranslations("venueTip");
  const all = await getMessages();
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";

  return (
    <NextIntlClientProvider messages={{ live: { case: all.live.case } }}>
      <div className="space-y-6">
        <section className="space-y-1">
          <p className="text-base font-medium">{page.venue.name}</p>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="text-muted-foreground text-base">{page.payoutMethods.length > 0 ? t("lead") : t("closed")}</p>
        </section>
        {page.payoutMethods.length > 0 ? (
          <TipCase target={{ venueSlug: page.venue.slug }} methods={page.payoutMethods} rates={page.rates} locale={locale} siteKey={siteKey} />
        ) : null}
      </div>
    </NextIntlClientProvider>
  );
}
