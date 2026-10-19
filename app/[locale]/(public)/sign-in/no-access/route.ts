import { NextResponse, type NextRequest } from "next/server";

import { publicOrigin } from "@/lib/http/origin";
import { defaultLocale, enabledLocales } from "@/lib/i18n/locales";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getActor, venueOf } from "@/server/auth";

// A session without a usable account (disabled, missing, neither an artist nor running a venue): sign
// it out on this device and explain on the sign-in page. A route handler, because a page cannot
// change cookies. Being a GET, any page could point at it: a session that does have a working artist
// account or venue is therefore never signed out here, only sent back to its own dashboard.
export async function GET(request: NextRequest, { params }: { params: Promise<{ locale: string }> }) {
  const { locale: requested } = await params;
  const locale = enabledLocales.find((l) => l === requested) ?? defaultLocale;
  const origin = publicOrigin(request);
  const actor = await getActor();
  if (actor?.artistId) return NextResponse.redirect(new URL(`/${locale}/dashboard`, origin));
  if (actor && (await venueOf(actor))) return NextResponse.redirect(new URL(`/${locale}/venue`, origin));

  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut({ scope: "local" });
  return NextResponse.redirect(new URL(`/${locale}/sign-in?error=no_access`, origin));
}
