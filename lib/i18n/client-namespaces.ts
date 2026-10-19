/**
 * Message namespaces that client components read (useTranslations in a "use client" file). The root
 * layout sends only these to the browser; a test keeps the list in step with the code.
 */
export const CLIENT_NAMESPACES = ["theme", "footer"] as const;

/**
 * Namespaces sent only by one page's own provider, never by the root layout: stage text has no place
 * in a listener's payload. Maps the namespace to the page that provides it.
 */
export const SCOPED_CLIENT_NAMESPACES = {
  stage: "app/[locale]/(auth)/stage/page.tsx",
  live: "app/[locale]/(public)/a/[slug]/live/page.tsx",
  booking: "app/[locale]/(public)/a/[slug]/venues/page.tsx",
  event: "app/[locale]/(public)/a/[slug]/event/page.tsx",
} as const;
