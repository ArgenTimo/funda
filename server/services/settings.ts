import { eq } from "drizzle-orm";
import { z } from "zod";

import type { Db } from "@/db/client";
import { account } from "@/db/schema";
import { enabledLocales } from "@/lib/i18n/locales";
import { hasModule, modules, normalizeModules } from "@/lib/modules";
import { themes } from "@/lib/theme/theme";
import type { Actor } from "./actor";
import { parseForm } from "./forms";

const settingsSchema = z.object({
  locale: z.enum(enabledLocales),
  theme: z.enum(themes),
});

export async function updateSettings(db: Db, actor: Actor, form: FormData) {
  const input = parseForm(settingsSchema, form);
  // A shown module's checkbox is "on" or absent (off); a module the form did not show keeps its value.
  const shown = new Set(String(form.get("shownModules") ?? "").split(","));
  const flags = normalizeModules(
    Object.fromEntries(modules.map((m) => [m, shown.has(m) ? form.get(`module_${m}`) === "on" : hasModule(actor, m)])),
  );
  await db.update(account).set({ locale: input.locale, theme: input.theme, modules: flags }).where(eq(account.id, actor.accountId));
  return input;
}
