import { NextResponse, type NextRequest } from "next/server";

import { defaultLocale, enabledLocales } from "@/lib/i18n/locales";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// A session without a usable artist account (disabled, missing): sign it out on this device and
// explain on the sign-in page. A route handler, because a page cannot change cookies.
export async function GET(request: NextRequest, { params }: { params: Promise<{ locale: string }> }) {
  const { locale: requested } = await params;
  const locale = enabledLocales.find((l) => l === requested) ?? defaultLocale;
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut({ scope: "local" });
  return NextResponse.redirect(new URL(`/${locale}/sign-in?error=no_access`, request.nextUrl.origin));
}
