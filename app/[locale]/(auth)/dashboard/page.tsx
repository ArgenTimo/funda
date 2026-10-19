import { getTranslations, setRequestLocale } from "next-intl/server";

import { Link } from "@/lib/i18n/navigation";
import { visibleSections } from "@/components/dashboard/sections";
import { hasModule } from "@/lib/modules";
import { requireArtist } from "@/server/auth";
import { getDb } from "@/server/db";
import { countNew } from "@/server/services/inbox";
import { getArtist } from "@/server/services/profile";
import { countOpenSettlements } from "@/server/services/settlements";

export default async function DashboardHome({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("dashboard");
  const actor = await requireArtist(locale);
  const sections = visibleSections(actor);
  const db = getDb();
  const [{ slug }, fresh, toConfirm] = await Promise.all([
    getArtist(db, actor),
    sections.includes("inbox") ? countNew(db, actor) : Promise.resolve(0),
    sections.includes("settlements") ? countOpenSettlements(db, actor) : Promise.resolve(0),
  ]);
  // The pages strangers see, to open and check or to share.
  const pages = [
    hasModule(actor, "artist_profile") ? { href: `/a/${slug}`, label: t("home.profileLink") } : null,
    hasModule(actor, "live") ? { href: `/a/${slug}/live`, label: t("home.liveLink") } : null,
  ].filter((p) => p !== null);

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">{t("home.title")}</h1>
      {toConfirm > 0 ? (
        // Money a bar says it handed over: on the first screen, not six cards down.
        <Link href="/dashboard/settlements" className="bg-secondary flex min-h-11 items-center rounded-lg px-4 py-3 text-base font-medium underline-offset-4 hover:underline">
          {t("home.toConfirmBanner", { count: toConfirm })}
        </Link>
      ) : null}
      {hasModule(actor, "live") ? (
        <Link href="/stage" className="bg-primary text-primary-foreground flex min-h-14 items-center justify-center rounded-lg px-4 text-lg font-semibold">
          {t("home.stage")}
        </Link>
      ) : null}
      {pages.length > 0 ? (
        <div className="space-y-2">
          <h2 className="text-lg font-semibold">{t("home.publicPages")}</h2>
          <ul className="space-y-1">
            {pages.map((p) => (
              <li key={p.href}>
                <Link href={p.href} className="inline-flex min-h-11 items-center text-base underline underline-offset-4">
                  {p.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <ul className="grid gap-2 sm:grid-cols-2">
        {sections.map((section) => (
          <li key={section}>
            <Link href={`/dashboard/${section}`} className="hover:bg-secondary block rounded-lg border p-4">
              <span className="block text-base font-medium">{t(`sections.${section}`)}</span>
              <span className="text-muted-foreground block text-sm">{t(`home.hints.${section}`)}</span>
              {section === "inbox" && fresh > 0 ? <span className="bg-primary text-primary-foreground mt-2 inline-block rounded-full px-2 py-0.5 text-sm font-medium">{t("home.newCount", { count: fresh })}</span> : null}
              {section === "settlements" && toConfirm > 0 ? (
                <span className="bg-primary text-primary-foreground mt-2 inline-block rounded-full px-2 py-0.5 text-sm font-medium">{t("home.toConfirmCount", { count: toConfirm })}</span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
