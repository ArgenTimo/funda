import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { CLIENT_NAMESPACES } from "./client-namespaces";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("client message namespaces", () => {
  it("cover every namespace a client component asks for", () => {
    const used = new Set<string>();
    for (const file of [...files("app"), ...files("components")]) {
      const source = readFileSync(file, "utf8");
      if (!/^["']use client["']/m.test(source)) continue;
      for (const match of source.matchAll(/useTranslations\(\s*["']([\w.]+)["']\s*\)/g)) used.add(match[1]!.split(".")[0]!);
    }
    expect([...used].sort()).toEqual([...CLIENT_NAMESPACES].sort());
  });
});
