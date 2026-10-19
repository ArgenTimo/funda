import { loadLocalEnv } from "../../scripts/lib/load-env";

loadLocalEnv();

export const env = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL!,
  anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY!,
  databaseUrl: process.env.DATABASE_URL!,
  /** The local stack's mail catcher (`supabase status`: MAILPIT_URL). */
  mailUrl: process.env.E2E_MAIL_URL ?? "http://127.0.0.1:54324",
};
