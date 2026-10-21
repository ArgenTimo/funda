import { createServerClient } from "@supabase/ssr";
import type { NextRequest, NextResponse } from "next/server";

import { supabaseAnonKey, supabaseUrl } from "./env";

export type CookieToSet = { name: string; value: string; options?: Parameters<NextResponse["cookies"]["set"]>[2] };

/**
 * Refresh the Auth session for this request. A renewed session is written into the request's own
 * cookies, so the page rendered for this same request sees it and does not refresh again; the
 * returned cookies go on the response for the browser.
 */
export async function refreshSession(request: NextRequest): Promise<CookieToSet[]> {
  const renewed: CookieToSet[] = [];
  const supabase = createServerClient(supabaseUrl(), supabaseAnonKey(), {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        for (const { name, value, options } of toSet) {
          request.cookies.set(name, value);
          renewed.push({ name, value, options });
        }
      },
    },
  });
  await supabase.auth.getUser();
  return renewed;
}

/**
 * Signed-in areas: refresh first, then route. The locale middleware forwards the request headers
 * as they are when it runs, so the renewed cookie reaches the page (docs/08, 2026-10-18 gap).
 */
export async function withFreshSession(
  request: NextRequest,
  route: (request: NextRequest) => NextResponse,
  refresh: (request: NextRequest) => Promise<CookieToSet[]> = refreshSession,
): Promise<NextResponse> {
  const renewed = await refresh(request);
  const response = route(request);
  for (const { name, value, options } of renewed) response.cookies.set(name, value, options);
  return response;
}
