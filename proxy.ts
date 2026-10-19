import type { NextRequest } from "next/server";
import createMiddleware from "next-intl/middleware";

import { routing } from "@/lib/i18n/routing";
import { withFreshSession } from "@/lib/supabase/proxy";

const intl = createMiddleware(routing);

// Signed-in areas (docs/04): the only pages that need a fresh Auth session.
const SIGNED_IN = /^\/[^/]+\/(dashboard|stage|venue|admin)(\/|$)/;

// Locale detection and the locale prefix. Detection order (docs/06): NEXT_LOCALE cookie (set from
// account.locale at sign-in), then Accept-Language, then the default; the geo header joins in step 10.
export default async function proxy(request: NextRequest) {
  if (SIGNED_IN.test(request.nextUrl.pathname)) return withFreshSession(request, intl);
  return intl(request);
}

export const config = {
  // Everything except route handlers, QR redirects, the Auth callback, Next internals and files.
  matcher: ["/((?!api|q/|auth/|_next|_vercel|.*\\..*).*)"],
};
