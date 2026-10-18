import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";

import { LocaleInput } from "@/components/dashboard/locale-input";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { Button } from "@/components/ui/button";
import { Link } from "@/lib/i18n/navigation";
import { parseTheme, THEME_COOKIE } from "@/lib/theme/theme";
import { signOut } from "@/server/actions/auth";
import { requireArtist } from "@/server/auth";
import { getDb } from "@/server/db";
import { getArtist } from "@/server/services/profile";
import { SECTIONS } from "@/components/dashboard/sections";



export default async function DashboardLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const actor = await requireArtist(locale);
  const artist = await getArtist(getDb(), actor);
  const t = await getTranslations("dashboard");
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-4">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b py-4">
        <Link href="/dashboard" className="text-lg font-semibold">
          {artist.displayName}
        </Link>
        <form action={signOut}>
          <LocaleInput locale={locale} />
          <Button type="submit" variant="ghost">
            {t("signOut")}
          </Button>
        </form>
      </header>
      <nav aria-label={t("navLabel")} className="-mx-4 overflow-x-auto border-b px-4">
        <ul className="flex gap-1 py-2">
          {SECTIONS.map((section) => (
            <li key={section}>
              <Link href={`/dashboard/${section}`} className="hover:bg-secondary inline-flex min-h-11 items-center rounded-md px-3 text-base whitespace-nowrap">
                {t(`sections.${section}`)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <main className="flex-1 py-6">{children}</main>
      <footer className="border-t py-4">
        <ThemeSwitcher initialTheme={theme} />
      </footer>
    </div>
  );
}
