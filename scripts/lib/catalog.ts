// Pure helpers for message catalogues: flatten to dotted keys, compare with the master, check that
// a translation kept every ICU placeholder.

export type Catalog = { [key: string]: string | Catalog };

export function flatten(catalog: Catalog, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(catalog)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") out.set(path, value);
    else for (const [k, v] of flatten(value, path)) out.set(k, v);
  }
  return out;
}

/** Rebuild a nested catalogue, ordering keys as in the master. */
export function unflatten(entries: Map<string, string>, masterOrder: string[]): Catalog {
  const root: Catalog = {};
  for (const path of masterOrder) {
    const value = entries.get(path);
    if (value === undefined) continue;
    const parts = path.split(".");
    let node = root;
    for (const part of parts.slice(0, -1)) {
      const next = node[part];
      if (typeof next === "object") node = next;
      else node = node[part] = {};
    }
    node[parts.at(-1)!] = value;
  }
  return root;
}

export type ParityReport = { missing: string[]; extra: string[] };

export function compareKeys(master: Catalog, other: Catalog): ParityReport {
  const want = new Set(flatten(master).keys());
  const have = new Set(flatten(other).keys());
  return {
    missing: [...want].filter((key) => !have.has(key)),
    extra: [...have].filter((key) => !want.has(key)),
  };
}

/** ICU argument names in a message: {name}, {count, plural, ...}. */
export function placeholders(message: string): string[] {
  const names = new Set<string>();
  for (const match of message.matchAll(/\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*[,}]/g)) names.add(match[1]!);
  return [...names].sort();
}

export function samePlaceholders(source: string, translation: string): boolean {
  return placeholders(source).join("|") === placeholders(translation).join("|");
}
