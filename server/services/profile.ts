import { eq } from "drizzle-orm";
import { z } from "zod";

import type { Db } from "@/db/client";
import { artist, type ArtistRates, type Socials } from "@/db/schema";
import type { ArtistActor } from "./actor";
import { accentColor, amountIn, checkbox, currencyCode, FormError, optionalText, optionalUrl, parseForm, requiredText } from "./forms";

export const SOCIAL_KEYS = ["instagram", "tiktok", "youtube", "spotify", "facebook", "whatsapp", "website"] as const;

export async function getArtist(db: Db, actor: ArtistActor) {
  const [row] = await db.select().from(artist).where(eq(artist.id, actor.artistId));
  return row!;
}

const profileSchema = z.object({
  displayName: requiredText(80),
  tagline: optionalText(120),
  bio: optionalText(2000),
  photoUrl: optionalUrl,
  videoUrl: optionalUrl,
  accentColor,
  useAccent: checkbox,
  kind: z.enum(["bar", "street", "both"]),
  termsText: optionalText(500),
  ...Object.fromEntries(SOCIAL_KEYS.filter((key) => key !== "website").map((key) => [`social_${key}`, optionalText(200)])),
  // Rendered as a link later, so it must be one people can open safely.
  social_website: optionalUrl,
});

export async function updateProfile(db: Db, actor: ArtistActor, form: FormData) {
  const input = parseForm(profileSchema, form) as z.infer<typeof profileSchema> & Record<string, string | null>;
  const socials: Socials = {};
  for (const key of SOCIAL_KEYS) {
    const value = input[`social_${key}`];
    if (value) socials[key] = value;
  }
  await db
    .update(artist)
    .set({
      displayName: input.displayName,
      tagline: input.tagline,
      bio: input.bio,
      photoUrl: input.photoUrl,
      videoUrl: input.videoUrl,
      accentColor: input.useAccent ? input.accentColor : null,
      kind: input.kind,
      termsText: input.termsText,
      socials,
    })
    .where(eq(artist.id, actor.artistId));
}

const ratesSchema = z.object({
  currency: currencyCode,
  barGigMode: z.enum(["fixed", "for_tips", "free"]),
  barGig: z.string().optional(),
  privateEventPerHour: z.string().optional(),
  note: optionalText(300),
  visibleToVenues: checkbox,
});

export async function updateRates(db: Db, actor: ArtistActor, form: FormData) {
  const input = parseForm(ratesSchema, form);
  const barGig = amountIn(input.currency, input.barGig, "barGig");
  if (input.barGigMode === "fixed" && barGig === null) throw new FormError("barGig");
  const rates: ArtistRates = { currency: input.currency, bar_gig_mode: input.barGigMode };
  // Kept in every mode, so switching to "for tips" and back does not lose the fee.
  if (barGig !== null) rates.bar_gig = barGig;
  const perHour = amountIn(input.currency, input.privateEventPerHour, "privateEventPerHour");
  if (perHour !== null) rates.private_event_per_hour = perHour;
  if (input.note) rates.note = input.note;
  await db.update(artist).set({ rates, visibleToVenues: input.visibleToVenues }).where(eq(artist.id, actor.artistId));
}
