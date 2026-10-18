// Module flags in account.modules (CLAUDE.md, rule 5). Read them only through hasModule().
// A module that is missing or not exactly `true` is off: an unreadable flag hides a block, it never
// shows one.

export const modules = [
  "artist_profile",
  "live",
  "tips",
  "requests",
  "booking",
  "events",
  "venue_tips",
  "venue_calendar",
  "map",
] as const;

export type Module = (typeof modules)[number];

export type ModuleFlags = Partial<Record<Module, boolean>>;

export function hasModule(owner: { modules: unknown } | null | undefined, name: Module): boolean {
  const flags = owner?.modules;
  if (typeof flags !== "object" || flags === null || Array.isArray(flags)) return false;
  return (flags as Record<string, unknown>)[name] === true;
}

/** Keep only known modules with boolean values: what setModules may store. */
export function normalizeModules(input: unknown): ModuleFlags {
  const out: ModuleFlags = {};
  if (typeof input !== "object" || input === null || Array.isArray(input)) return out;
  for (const name of modules) {
    const value = (input as Record<string, unknown>)[name];
    if (typeof value === "boolean") out[name] = value;
  }
  return out;
}

export const allModulesOn: ModuleFlags = Object.fromEntries(modules.map((m) => [m, true]));
