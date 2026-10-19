"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { THEME_COOKIE, THEME_COOKIE_MAX_AGE_SEC } from "@/lib/theme/theme";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireArtist } from "../auth";
import { getDb } from "../db";
import { updateSettings } from "../services/settings";
import { FormError } from "../services/forms";
import { formLocale } from "./run";

const email = z.string().trim().toLowerCase().max(320).email();

async function siteOrigin(): Promise<string> {
  // Supabase only redirects to URLs on its allow-list, so a forged Origin cannot send the link elsewhere.
  const origin = (await headers()).get("origin");
  return origin ?? process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
}

/** Magic link sign-in for existing accounts only: listeners never register, artists are invited. */
export async function signIn(form: FormData) {
  const locale = formLocale(form);
  const parsed = email.safeParse(form.get("email") ?? "");
  if (!parsed.success) redirect(`/${locale}/sign-in?error=email`);

  const supabase = await createSupabaseServerClient();
  const next = `/${locale}/dashboard`;
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data,
    options: { shouldCreateUser: false, emailRedirectTo: `${await siteOrigin()}/auth/callback?next=${encodeURIComponent(next)}` },
  });
  // The same answer whether or not the address has an account, so the form reveals nothing.
  if (error?.status === 429) redirect(`/${locale}/sign-in?error=rate_limited`);
  redirect(`/${locale}/sign-in?sent=1`);
}

export async function signOut(form: FormData) {
  const locale = formLocale(form);
  const supabase = await createSupabaseServerClient();
  // This device only: signing out on a laptop must not end stage mode on the phone mid-show.
  await supabase.auth.signOut({ scope: "local" });
  redirect(`/${locale}`);
}

/** Language, theme and module flags; the language and theme also become cookies right away. */
export async function saveSettings(form: FormData) {
  const locale = formLocale(form);
  const actor = await requireArtist(locale);
  let saved: { locale: string; theme: string };
  try {
    saved = await updateSettings(getDb(), actor, form);
  } catch (error) {
    if (error instanceof FormError) redirect(`/${locale}/dashboard/settings?error=${error.field}`);
    throw error;
  }
  const store = await cookies();
  store.set(THEME_COOKIE, saved.theme, { path: "/", maxAge: THEME_COOKIE_MAX_AGE_SEC, sameSite: "lax" });
  store.set("NEXT_LOCALE", saved.locale, { path: "/", maxAge: THEME_COOKIE_MAX_AGE_SEC, sameSite: "lax" });
  redirect(`/${saved.locale}/dashboard/settings?status=saved`);
}
