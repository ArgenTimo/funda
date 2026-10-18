// Theme preference (docs/06-i18n-and-theming.md). Anonymous visitors keep it in a cookie; from build
// step 3 a signed-in account stores the same values in account.theme.

export const themes = ["system", "light", "dark"] as const;

export type Theme = (typeof themes)[number];

export const THEME_COOKIE = "theme";

export const THEME_COOKIE_MAX_AGE_SEC = 60 * 60 * 24 * 365;

export function parseTheme(value: string | undefined | null): Theme {
  return themes.find((theme) => theme === value) ?? "system";
}

export function themeCookie(theme: Theme): string {
  return `${THEME_COOKIE}=${theme}; Path=/; Max-Age=${THEME_COOKIE_MAX_AGE_SEC}; SameSite=Lax`;
}

/** Browser only: remember the choice and repaint without a reload. */
export function applyTheme(theme: Theme): void {
  document.cookie = themeCookie(theme);
  document.documentElement.dataset.theme = theme;
}
