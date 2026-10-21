import { hasModule, type Module } from "@/lib/modules";

export const SECTIONS = ["inbox", "profile", "rates", "repertoire", "payouts", "settlements", "schedule", "availability", "qr", "settings"] as const;

export type Section = (typeof SECTIONS)[number];

/** A section shows when any module that uses it is on; profile, schedule and settings always do. */
const NEEDS: Partial<Record<Section, Module[]>> = {
  // Requests come from the booking page and the event form; reviews from the live page.
  inbox: ["booking", "events", "live", "artist_profile"],
  rates: ["artist_profile", "booking", "events"],
  repertoire: ["live", "requests", "booking", "artist_profile"],
  payouts: ["tips", "requests"],
  // Shows "through the venue" collect tips and paid requests.
  settlements: ["tips", "requests"],
  availability: ["booking"],
  // A code for each page a stranger opens: live, profile, booking page, event form.
  qr: ["live", "artist_profile", "booking", "events"],
};

export function visibleSections(owner: { modules: unknown }): Section[] {
  return SECTIONS.filter((section) => NEEDS[section]?.some((m) => hasModule(owner, m)) ?? true);
}
