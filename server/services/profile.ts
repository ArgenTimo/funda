import { eq } from "drizzle-orm";
import { z } from "zod";

import type { Db } from "@/db/client";
import { artist, type Socials } from "@/db/schema";
import type { ArtistActor } from "./actor";
import { accentColor, checkbox, optionalText, optionalUrl, parseForm, requiredText } from "./forms";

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
