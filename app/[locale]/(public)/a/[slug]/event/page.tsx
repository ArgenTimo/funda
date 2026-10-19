import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";

import { EventForm } from "@/components/booking/event-form";
import { getDb } from "@/server/db";
import { getEventPageCached } from "@/server/services/booking";

// "Invite to your event" (docs/01, docs/04 `/a/[slug]/event`): a birthday, a wedding, a company
// party. No account; the request lands in the artist's inbox, and the artist answers the contact.

type Props = { params: Promise<{ locale: string; slug: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const page = await getEventPageCached(slug, getDb());
  if (!page) return {};
  const t = await getTranslations({ locale, namespace: "event" });
  return { title: t("metaTitle", { name: page.artist.displayName }) };
}

export default async function EventPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const page = await getEventPageCached(slug, getDb());
  if (!page) notFound();
  const t = await getTranslations("event");
  const all = await getMessages();

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{t("title", { name: page.artist.displayName })}</h1>
        <p className="text-muted-foreground text-base">{t("lead")}</p>
      </header>
      <NextIntlClientProvider messages={{ event: all.event }}>
        <EventForm artistSlug={page.artist.slug} artistName={page.artist.displayName} profile={page.profile} siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? ""} />
      </NextIntlClientProvider>
    </div>
  );
}
