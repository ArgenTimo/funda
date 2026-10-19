import { getLocale, getTranslations } from "next-intl/server";

import { DEFAULT_TIME_ZONE } from "@/lib/time";
import type { PublicReviews } from "@/server/services/profile-page";

const STAR = "★";
const NO_STAR = "☆";
const SEP = " · ";

/** What people said: the average, then the newest reviews with words. Nothing when there are none. */
export async function Reviews({ reviews }: { reviews: PublicReviews }) {
  if (reviews.count === 0) return null;
  const t = await getTranslations("profile");
  const locale = await getLocale();
  const day = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: DEFAULT_TIME_ZONE });
  return (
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
  );
}
