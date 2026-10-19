/**
 * Message namespaces that client components read (useTranslations in a "use client" file). The root
 * layout sends only these to the browser; a test keeps the list in step with the code.
 */
export const CLIENT_NAMESPACES = ["theme", "footer"] as const;
