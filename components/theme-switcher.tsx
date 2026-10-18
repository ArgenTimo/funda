"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Monitor, Moon, Sun } from "lucide-react";

import { cn } from "@/lib/utils";
import { applyTheme, themes, type Theme } from "@/lib/theme/theme";

const ICONS = { system: Monitor, light: Sun, dark: Moon } satisfies Record<Theme, unknown>;

export function ThemeSwitcher({ initialTheme }: { initialTheme: Theme }) {
  const t = useTranslations("theme");
  const [theme, setTheme] = useState<Theme>(initialTheme);

  function choose(next: Theme) {
    applyTheme(next);
    setTheme(next);
  }

  return (
    <div role="group" aria-label={t("label")} className="inline-flex flex-wrap rounded-md border p-0.5">
      {themes.map((option) => {
        const Icon = ICONS[option];
        const active = option === theme;
        return (
          <button
            key={option}
            type="button"
            aria-pressed={active}
            onClick={() => choose(option)}
            className={cn(
              "inline-flex min-h-11 items-center gap-1.5 rounded-sm px-3 text-base transition-colors",
              active ? "bg-secondary text-secondary-foreground font-medium" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon aria-hidden className="size-4" />
            {t(option)}
          </button>
        );
      })}
    </div>
  );
}
