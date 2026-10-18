import { getTranslations } from "next-intl/server";

import { LocaleInput } from "@/components/dashboard/locale-input";
import { SectionNav } from "@/components/dashboard/section-nav";
import { visibleSections } from "@/components/dashboard/sections";
import { Button } from "@/components/ui/button";
import { Link } from "@/lib/i18n/navigation";
import { signOut } from "@/server/actions/auth";
import { requireArtist } from "@/server/auth";
import { getDb } from "@/server/db";
import { getArtist } from "@/server/services/profile";

// The theme is chosen in Settings and stored on the account, so the dashboard has no footer switch.
export default async function DashboardLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const actor = await requireArtist(locale);
  const artist = await getArtist(getDb(), actor);
  const t = await getTranslations("dashboard");
  const items = visibleSections(actor).map((section) => ({ href: `/dashboard/${section}`, text: t(`sections.${section}`) }));

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-4">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b py-2">
        <Link href="/dashboard" className="inline-flex min-h-11 items-center text-lg font-semibold">
          {artist.displayName}
        </Link>
        <form action={signOut}>
          <LocaleInput locale={locale} />
          <Button type="submit" variant="ghost">
            {t("signOut")}
          </Button>
        </form>
      </header>
      <SectionNav label={t("navLabel")} items={items} />
      <main className="flex-1 py-6">{children}</main>
    </div>
  );
}
