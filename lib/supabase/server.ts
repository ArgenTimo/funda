import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { supabaseAnonKey, supabaseUrl } from "./env";

/**
 * Supabase Auth for server components, server actions and route handlers. Only the Auth session goes
 * through it; data goes through Drizzle (docs/02).
 */
export async function createSupabaseServerClient() {
  const store = await cookies();
  return createServerClient(supabaseUrl(), supabaseAnonKey(), {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (toSet) => {
        try {
          for (const { name, value, options } of toSet) store.set(name, value, options);
        } catch {
          // A server component cannot set cookies; the proxy refreshes the session instead.
        }
      },
    },
  });
}
