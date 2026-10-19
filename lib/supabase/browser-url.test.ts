import { describe, expect, it } from "vitest";

import { browserSupabaseUrl } from "./browser-url";

describe("browserSupabaseUrl", () => {
  it("points a phone on the Wi-Fi at the laptop running the local stack", () => {
    expect(browserSupabaseUrl("http://127.0.0.1:54321", "192.168.1.34:3000")).toBe("http://192.168.1.34:54321");
    expect(browserSupabaseUrl("http://localhost:54321", "10.0.0.5:3000")).toBe("http://10.0.0.5:54321");
  });

  it("leaves the address alone on the laptop itself and in production", () => {
    expect(browserSupabaseUrl("http://127.0.0.1:54321", "localhost:3000")).toBe("http://127.0.0.1:54321");
    expect(browserSupabaseUrl("https://abc.supabase.co", "192.168.1.34:3000")).toBe("https://abc.supabase.co");
    expect(browserSupabaseUrl("http://127.0.0.1:54321", null)).toBe("http://127.0.0.1:54321");
  });

  it("never sends a browser to a public host it was not configured with", () => {
    expect(browserSupabaseUrl("http://127.0.0.1:54321", "evil.example")).toBe("http://127.0.0.1:54321");
    expect(browserSupabaseUrl("http://127.0.0.1:54321", "8.8.8.8:3000")).toBe("http://127.0.0.1:54321");
  });
});
