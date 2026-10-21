import { afterEach, describe, expect, it, vi } from "vitest";

import { isLoopback, qrOrigin } from "./origin";

afterEach(() => vi.unstubAllEnvs());

const headers = (entries: Record<string, string>) => new Headers(entries);

describe("qrOrigin", () => {
  it("uses the configured site in production, whatever host the request came on", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://funda.example/");
    expect(qrOrigin(headers({ host: "funda-abc.a.run.app" }))).toBe("https://funda.example");
  });

  it("uses the address the dashboard was opened on when the site is this computer", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
    expect(qrOrigin(headers({ host: "192.168.1.20:3000" }))).toBe("http://192.168.1.20:3000");
    expect(qrOrigin(headers({ host: "192.168.1.20:3000", "x-forwarded-proto": "https" }))).toBe("https://192.168.1.20:3000");
  });

  it("falls back to the configured site with no Host header", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
    expect(qrOrigin(headers({}))).toBe("http://localhost:3000");
  });
});

describe("isLoopback", () => {
  it("knows addresses only this computer opens", () => {
    expect(isLoopback("http://localhost:3100")).toBe(true);
    expect(isLoopback("http://127.0.0.1:3000")).toBe(true);
    expect(isLoopback("http://192.168.1.20:3000")).toBe(false);
    expect(isLoopback("https://funda.example")).toBe(false);
  });
});
