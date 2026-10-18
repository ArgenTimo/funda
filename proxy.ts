import createMiddleware from "next-intl/middleware";
import { routing } from "@/lib/i18n/routing";

// Locale detection and the locale prefix. Detection order (docs/06): NEXT_LOCALE cookie, then
// Accept-Language, then the default. account.locale joins in build step 3, the geo header in step 10.
export default createMiddleware(routing);

export const config = {
  // Everything except route handlers, QR redirects, Next internals and files with an extension.
  matcher: ["/((?!api|q/|_next|_vercel|.*\\..*).*)"],
};
