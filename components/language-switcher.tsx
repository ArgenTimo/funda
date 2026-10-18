"use client";

import { useLocale, useTranslations } from "next-intl";

import nativeNames from "@/messages/_native-names.json";
import { enabledLocales } from "@/lib/i18n/locales";
import { Link, usePathname } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

export function LanguageSwitcher() {
  const t = useTranslations("footer");
  const current = useLocale();
  const pathname = usePathname();

  return (
    <nav aria-label={t("language")}>
      <ul className="flex flex-wrap gap-1">
        {enabledLocales.map((locale) => (
          <li key={locale}>
            <Link
              href={pathname}
              locale={locale}
              lang={locale}
              hrefLang={locale}
              aria-current={locale === current ? "true" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center rounded-md px-3 text-base",
                locale === current ? "bg-secondary font-medium" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {nativeNames[locale]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
