import { createServerClient } from "@supabase/ssr";
import type { NextRequest, NextResponse } from "next/server";

import { supabaseAnonKey, supabaseUrl } from "./env";

/**
 * Refresh the Auth session cookies on a response the locale middleware already built. Called only for
 * signed-in areas, so public pages pay no round trip to the Auth server.
 */
export async function refreshSession(request: NextRequest, response: NextResponse): Promise<NextResponse> {
  const supabase = createServerClient(supabaseUrl(), supabaseAnonKey(), {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        for (const { name, value, options } of toSet) {
          request.cookies.set(name, value);
          response.cookies.set(name, value, options);
        }
      },
    },
  });
  await supabase.auth.getUser();
  return response;
}
