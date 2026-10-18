import { redirect } from "next/navigation";

import { defaultLocale, enabledLocales, type AppLocale } from "@/lib/i18n/locales";
import { requireArtist } from "../auth";
import { getDb } from "../db";
import type { Db } from "@/db/client";
import { NotFoundError, type ArtistActor } from "../services/actor";
import { FormError } from "../services/forms";

export function formLocale(form: FormData): AppLocale {
  const value = form.get("locale");
  return enabledLocales.find((l) => l === value) ?? defaultLocale;
}

/**
 * Run a dashboard write: sign-in and ownership first, then the service, then back to `path` with the
 * outcome in the query string (the dashboard forms work without JavaScript).
 */
export async function runArtistAction(
  form: FormData,
  path: string,
  work: (db: Db, actor: ArtistActor) => Promise<string | void>,
): Promise<never> {
  const locale = formLocale(form);
  const actor = await requireArtist(locale);
  let target = `/${locale}${path}?status=saved`;
  try {
    const next = await work(getDb(), actor);
    if (next) target = `/${locale}${next}`;
  } catch (error) {
    if (error instanceof FormError) target = `/${locale}${path}?error=${encodeURIComponent(error.field)}`;
    else if (error instanceof NotFoundError) target = `/${locale}${path}?error=not_found`;
    else throw error;
  }
  redirect(target);
}
