import { eq } from "drizzle-orm";
import { z } from "zod";

import type { Db } from "@/db/client";
import { account } from "@/db/schema";
import { enabledLocales } from "@/lib/i18n/locales";
import { modules, normalizeModules } from "@/lib/modules";
import { themes } from "@/lib/theme/theme";
import type { Actor } from "./actor";
import { parseForm } from "./forms";

const settingsSchema = z.object({
  locale: z.enum(enabledLocales),
  theme: z.enum(themes),
});

export async function updateSettings(db: Db, actor: Actor, form: FormData) {
  const input = parseForm(settingsSchema, form);
  // Every module checkbox in the form is either "on" or absent; absent means off.
  const flags = normalizeModules(Object.fromEntries(modules.map((m) => [m, form.get(`module_${m}`) === "on"])));
  await db.update(account).set({ locale: input.locale, theme: input.theme, modules: flags }).where(eq(account.id, actor.accountId));
  return input;
}
