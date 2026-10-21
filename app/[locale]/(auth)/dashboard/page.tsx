import { getTranslations, setRequestLocale } from "next-intl/server";

import { Link } from "@/lib/i18n/navigation";
import { visibleSections } from "@/components/dashboard/sections";
import { hasModule } from "@/lib/modules";
import { requireArtist } from "@/server/auth";

export default async function DashboardHome({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("dashboard");
  const actor = await requireArtist(locale);
  const sections = visibleSections(actor);

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">{t("home.title")}</h1>
      {hasModule(actor, "live") ? (
        <Link href="/stage" className="bg-primary text-primary-foreground flex min-h-14 items-center justify-center rounded-lg px-4 text-lg font-semibold">
          {t("home.stage")}
        </Link>
      ) : null}
      <ul className="grid gap-2 sm:grid-cols-2">
        {sections.map((section) => (
          <li key={section}>
            <Link href={`/dashboard/${section}`} className="hover:bg-secondary block rounded-lg border p-4">
              <span className="block text-base font-medium">{t(`sections.${section}`)}</span>
              <span className="text-muted-foreground block text-sm">{t(`home.hints.${section}`)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
