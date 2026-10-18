import { cookies } from "next/headers";

import { LanguageSwitcher } from "@/components/language-switcher";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { parseTheme, THEME_COOKIE } from "@/lib/theme/theme";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-4">
      <main className="flex-1 py-10">{children}</main>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t py-4">
        <LanguageSwitcher />
        <ThemeSwitcher initialTheme={theme} />
      </footer>
    </div>
  );
}
