import { hasModule, type Module } from "@/lib/modules";

export const SECTIONS = ["profile", "rates", "repertoire", "payouts", "schedule", "availability", "settings"] as const;

export type Section = (typeof SECTIONS)[number];

/** A section shows when any module that uses it is on; profile, schedule and settings always do. */
const NEEDS: Partial<Record<Section, Module[]>> = {
  rates: ["artist_profile", "booking", "events"],
  repertoire: ["live", "requests", "booking", "artist_profile"],
  payouts: ["tips", "requests"],
  availability: ["booking"],
};

export function visibleSections(owner: { modules: unknown }): Section[] {
  return SECTIONS.filter((section) => NEEDS[section]?.some((m) => hasModule(owner, m)) ?? true);
}
