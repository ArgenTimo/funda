import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { Link } from "@/lib/i18n/navigation";
import { DEFAULT_TIME_ZONE } from "@/lib/time";
import { getDb } from "@/server/db";
import { getProfilePageCached, type ProfileShow } from "@/server/services/profile-page";

// The artist's public profile (docs/01 "About the artist", docs/04): opened from the listener card QR
// or a link in a bio. Server-rendered HTML only, no island of its own: the page is read, not used.
// Every block hides itself when it has nothing to show (CLAUDE.md rule 5).

type Props = { params: Promise<{ locale: string; slug: string }> };

export const dynamic = "force-dynamic";

const STAR = "★";
const NO_STAR = "☆";
const SEP = " · ";

const initial = (name: string) => Array.from(name.trim())[0]?.toLocaleUpperCase() ?? "";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const page = await getProfilePageCached(slug, getDb());
  if (!page) return {};
  const t = await getTranslations({ locale, namespace: "profile" });
  return {
    title: t("metaTitle", { name: page.artist.displayName }),
    description: page.artist.tagline ?? undefined,
    openGraph: { title: page.artist.displayName, description: page.artist.tagline ?? undefined, images: page.artist.photoUrl ? [page.artist.photoUrl] : undefined },
  };
}

export default async function ProfilePage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const page = await getProfilePageCached(slug, getDb());
  if (!page) notFound();
  const t = await getTranslations("profile");
  const { artist, shows, reviews } = page;
  const when = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: DEFAULT_TIME_ZONE });
  const day = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: DEFAULT_TIME_ZONE });
  const place = (s: ProfileShow) => [s.venueName ?? t("noVenue"), s.venueCity].filter(Boolean).join(SEP);

  return (
    <div className="space-y-10">
      <header className="space-y-4">
        {artist.photoUrl ? (
          // An address the artist typed: any host, so no image optimizer in between. A background
          // over the initial: if the address stops working, the circle shows the initial, not a
          // broken image with clipped alt text.
          <div
            role="img"
            aria-label={t("photoAlt", { name: artist.displayName })}
            className="bg-muted text-muted-foreground flex size-40 items-center justify-center rounded-full bg-cover bg-center text-5xl font-semibold"
            style={{ backgroundImage: `url(${JSON.stringify(artist.photoUrl)})` }}
          >
            <span aria-hidden="true">{initial(artist.displayName)}</span>
          </div>
        ) : null}
        <div className="space-y-1 border-s-4 ps-3" style={artist.accentColor ? { borderColor: artist.accentColor } : undefined}>
          <h1 className="text-3xl font-semibold tracking-tight">{artist.displayName}</h1>
          {artist.tagline ? <p className="text-muted-foreground text-lg">{artist.tagline}</p> : null}
        </div>
        {page.liveNow ? (
          <Link href={`/a/${artist.slug}/live`} className="bg-primary text-primary-foreground flex min-h-12 items-center justify-between gap-3 rounded-md px-4 text-lg font-semibold">
            <span>{t("liveNow")}</span>
            <span className="text-base font-normal">{t("liveNowLink")}</span>
          </Link>
        ) : null}
        {artist.bio ? <p className="text-base leading-relaxed whitespace-pre-line">{artist.bio}</p> : null}
        {artist.videoUrl ? (
          <a href={artist.videoUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-base font-medium underline underline-offset-4">
            {t("video")}
          </a>
        ) : null}
      </header>

      {artist.socials.length > 0 ? (
        <section className="space-y-3" aria-labelledby="socials">
          <h2 id="socials" className="text-xl font-semibold">{t("socials")}</h2>
          <ul className="flex flex-wrap gap-2">
            {artist.socials.map((s) => (
              <li key={s.key}>
                <a href={s.href} target="_blank" rel="noopener noreferrer me" className="border-input inline-flex min-h-11 items-center gap-2 rounded-md border px-3 text-base">
                  <span className="font-medium">{t(`social.${s.key}`)}</span>
                  {s.handle ? <span className="text-muted-foreground">{s.handle}</span> : null}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="space-y-3" aria-labelledby="schedule">
        <h2 id="schedule" className="text-xl font-semibold">{t("schedule")}</h2>
        {shows.length === 0 ? (
          <p className="text-muted-foreground text-base">{t("noShows")}</p>
        ) : (
          <ul className="divide-y">
            {shows.map((s) => (
              <li key={s.id} className="py-3">
                <p className="text-base font-medium first-letter:uppercase">
                  {s.live ? t("scheduleLive") : when.format(new Date(s.startsAt))}
                </p>
                <p className="text-muted-foreground text-base">{place(s)}</p>
                {s.venueAddress ? <p className="text-muted-foreground text-base">{s.venueAddress}</p> : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {reviews.count > 0 ? (
        <section className="space-y-3" aria-labelledby="reviews">
          <h2 id="reviews" className="text-xl font-semibold">{t("reviews")}</h2>
          {reviews.average !== null ? (
            <p className="text-base">{t("reviewsSummary", { average: reviews.average.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), count: reviews.count })}</p>
          ) : null}
          <ul className="space-y-4">
            {reviews.latest.map((r) => (
              <li key={r.id} className="space-y-1">
                <p className="text-lg tracking-wider">
                  <span aria-hidden="true">{STAR.repeat(r.rating) + NO_STAR.repeat(5 - r.rating)}</span>
                  <span className="sr-only">{t("ratingLabel", { n: r.rating })}</span>
                </p>
                <blockquote className="text-base leading-relaxed whitespace-pre-line">{r.text}</blockquote>
                <p className="text-muted-foreground text-base">{[r.fromVenue ? t("fromVenue") : t("fromListener"), day.format(new Date(r.createdAt))].join(SEP)}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
