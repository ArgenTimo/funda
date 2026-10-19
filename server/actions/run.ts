import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import type { Db } from "@/db/client";
import { defaultLocale, enabledLocales, type AppLocale } from "@/lib/i18n/locales";
import { IllegalTransitionError } from "@/lib/domain/status-machine";
import { requireArtist, requireVenue } from "../auth";
import { getDb } from "../db";
import { NotFoundError, type ArtistActor, type VenueActor } from "../services/actor";
import { FormError } from "../services/forms";

/** What a form gets back when it was sent by the ActionForm component (JavaScript on). */
export type ActionResult = { error: string; field: string };

/** Set by ActionForm: the answer to an invalid form is data, so the page keeps what was typed. */
export const JS_FIELD = "_js";

export function formLocale(form: FormData): AppLocale {
  const value = form.get("locale");
  return enabledLocales.find((l) => l === value) ?? defaultLocale;
}

/** The message key and the input to point at, or null for an error that is not the form's fault. */
function errorKey(error: unknown): { key: string; field: string } | null {
  if (error instanceof FormError) return { key: error.reason ?? error.field, field: error.field };
  if (error instanceof NotFoundError) return { key: "not_found", field: "not_found" };
  // A repeated tap on a slow network re-sends a transition that already happened.
  if (error instanceof IllegalTransitionError) return { key: "status", field: "status" };
  return null;
}

export async function errorMessage(locale: string, key: string): Promise<string> {
  const t = await getTranslations({ locale, namespace: "dashboard.feedback" });
  const path = `errors.${key}`;
  return t.has(path) ? t(path) : t("errors.generic");
}

/**
 * Run a dashboard write: sign-in and ownership first, then the service. Success goes back to `path`
 * (or where `work` says) with `?status=saved`. An invalid form returns the message when JavaScript
 * sent it, and otherwise goes back with `?error=` so the no-JS path still works.
 */
export async function runArtistAction(
  form: FormData,
  path: string,
  work: (db: Db, actor: ArtistActor) => Promise<string | void>,
): Promise<ActionResult> {
  return runAction(form, path, requireArtist, work);
}

/** The same for the venue dashboard: the venue the signed-in account runs. */
export async function runVenueAction(form: FormData, path: string, work: (db: Db, actor: VenueActor) => Promise<string | void>): Promise<ActionResult> {
  return runAction(form, path, requireVenue, work);
}

async function runAction<A>(
  form: FormData,
  path: string,
  require: (locale: string) => Promise<A>,
  work: (db: Db, actor: A) => Promise<string | void>,
): Promise<ActionResult> {
  const locale = formLocale(form);
  const actor = await require(locale);
  let target: string;
  try {
    const next = await work(getDb(), actor);
    target = `/${locale}${next ?? `${path}?status=saved`}`;
  } catch (error) {
    const refusal = errorKey(error);
    if (refusal === null) throw error;
    if (form.get(JS_FIELD) === "1") return { error: await errorMessage(locale, refusal.key), field: refusal.field };
    target = `/${locale}${path}?error=${encodeURIComponent(refusal.key)}`;
  }
  redirect(target);
}
