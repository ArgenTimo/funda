import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";

import { account } from "@/db/schema";
import { defaultLocale, enabledLocales } from "@/lib/i18n/locales";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { THEME_COOKIE, THEME_COOKIE_MAX_AGE_SEC } from "@/lib/theme/theme";
import { getDb } from "@/server/db";

// The magic link lands here: trade the one-time code for a session, then restore the account's
// language and theme (docs/06: account.locale comes first once someone is signed in).
/**
 * The public origin. Behind Cloud Run the request URL can carry the internal host; the forwarded host
 * is trusted only when it is the configured site, since anyone can send that header.
 */
function publicOrigin(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-host");
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  if (forwarded && site && new URL(site).host === forwarded) return new URL(site).origin;
  return request.nextUrl.origin;
}

export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const origin = publicOrigin(request);
  const requested = url.searchParams.get("next") ?? "";
  // Only paths on this site: "/x", never "//host" or "https://host".
  const next = /^\/(?!\/)[\w\-/]*$/.test(requested) ? requested : `/${defaultLocale}/dashboard`;
  const pathLocale = enabledLocales.find((l) => next.startsWith(`/${l}/`)) ?? defaultLocale;

  const code = url.searchParams.get("code");
  const supabase = await createSupabaseServerClient();
  const { data, error } = code ? await supabase.auth.exchangeCodeForSession(code) : { data: null, error: true };
  if (error || !data?.user) {
    return NextResponse.redirect(new URL(`/${pathLocale}/sign-in?error=link`, origin));
  }

  const [row] = await getDb().select({ locale: account.locale, theme: account.theme }).from(account).where(eq(account.id, data.user.id));
  const locale = enabledLocales.find((l) => l === row?.locale);
  const target = locale ? next.replace(/^\/[^/]+/, `/${locale}`) : next;
  const response = NextResponse.redirect(new URL(target, origin));
  const cookie = { path: "/", maxAge: THEME_COOKIE_MAX_AGE_SEC, sameSite: "lax" as const };
  if (row) response.cookies.set(THEME_COOKIE, row.theme, cookie);
  if (locale) response.cookies.set("NEXT_LOCALE", locale, cookie);
  return response;
}
