import type { ModuleFlags } from "@/lib/modules";

export type Actor = {
  accountId: string;
  role: "artist" | "venue_admin" | "admin";
  modules: ModuleFlags;
  locale: string | null;
  theme: "system" | "light" | "dark";
  artistId: string | null;
};

export type ArtistActor = Actor & { artistId: string };

/** The row does not exist or is not the actor's: the two are deliberately indistinguishable. */
export class NotFoundError extends Error {
  constructor(what: string) {
    super(`${what} not found`);
    this.name = "NotFoundError";
  }
}
