import { describe, expect, it } from "vitest";
import { z } from "zod";

import { DEVICE_COOKIE, hashIp } from "./device";
import { runPublicAction, PublicActionError, type PipelineDeps } from "./public-action";

const SALT = "s".repeat(32);
const DEVICE = "6f1c2a4e-0b7d-4c1e-9a3f-2d5b8e7c1a01";
const schema = z.object({ songId: z.string().uuid() }).strict();
const SONG = "3d2b1f0e-6c1d-4f8e-9b7a-5e4d3c2b1a00";

/** An in-memory log standing in for action_log. */
function fakeDeps(overrides: Partial<PipelineDeps> = {}) {
  const log: Array<{ kind: string; device: string; ip: string | null; at: Date }> = [];
  const deps: PipelineDeps = {
    verifyTurnstile: async (token) => token === "pass",
    countRecent: async (kind, by, hash, since) => log.filter((r) => r.kind === kind && (by === "device" ? r.device : r.ip) === hash && r.at >= since).length,
    record: async (kind, device, ip) => void log.push({ kind, device, ip, at: new Date() }),
    salt: SALT,
    now: () => new Date(),
    ...overrides,
  };
  return { deps, log };
}

const request = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("http://localhost/api/x", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { cookie: `${DEVICE_COOKIE}=${DEVICE}`, "x-forwarded-for": "198.51.100.1, 203.0.113.7", ...headers } });

const spec = { kind: "vote", schema, limits: { perDeviceHour: 2, perIpHour: 3 } };
const ok = async () => ({ body: { ok: true } });

describe("runPublicAction", () => {
  it("runs the handler once every stage passes, with the device as a hash only", async () => {
    const { deps, log } = fakeDeps();
    let caller = "";
    const res = await runPublicAction(request({ songId: SONG, turnstileToken: "pass" }), spec, deps, async (input, c) => {
      caller = c.deviceHash;
      expect(input).toEqual({ songId: SONG });
      return { body: { ok: true } };
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(caller).toMatch(/^[0-9a-f]{64}$/);
    expect(caller).not.toContain(DEVICE);
    expect(log).toHaveLength(1);
    expect(log[0]!.ip).not.toContain("203.0.113.7");
    expect(log[0]!.ip).toBe(hashIp("203.0.113.7", SALT));
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("1. refuses bad input before anything else, with 400", async () => {
    const { deps, log } = fakeDeps();
    for (const body of ["not json", [1], { songId: "nope", turnstileToken: "pass" }, { songId: SONG, extra: 1, turnstileToken: "pass" }]) {
      const res = await runPublicAction(request(body), spec, deps, ok);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: "invalid" });
    }
    expect((await runPublicAction(request("x".repeat(9000)), spec, deps, ok)).status).toBe(413);
    expect(log).toHaveLength(0);
  });

  it("2. refuses a failing or missing Turnstile token with 403", async () => {
    const { deps, log } = fakeDeps();
    expect((await runPublicAction(request({ songId: SONG, turnstileToken: "fail" }), spec, deps, ok)).status).toBe(403);
    expect((await runPublicAction(request({ songId: SONG }), spec, deps, ok)).status).toBe(403);
    expect(log).toHaveLength(0);
  });

  it("3. gives a new device a random id in an httpOnly cookie", async () => {
    const { deps } = fakeDeps();
    const res = await runPublicAction(request({ songId: SONG, turnstileToken: "pass" }, { cookie: "" }), spec, deps, ok);
    const cookie = res.headers.get("set-cookie")!;
    expect(cookie).toMatch(new RegExp(`^${DEVICE_COOKIE}=[0-9a-f-]{36}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax`));
  });

  it("4. answers 429 past the device limit, and past the IP limit for new devices", async () => {
    const { deps } = fakeDeps();
    const send = (cookie?: string) => runPublicAction(request({ songId: SONG, turnstileToken: "pass" }, cookie === undefined ? {} : { cookie }), spec, deps, ok);
    expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(200);
    const limited = await send();
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual({ error: "rate_limited" });
    // Another device from the same address: one more fits under the IP limit, then it is refused.
    expect((await send(`${DEVICE_COOKIE}=7a1c2a4e-0b7d-4c1e-9a3f-2d5b8e7c1a02`)).status).toBe(200);
    expect((await send(`${DEVICE_COOKIE}=8b1c2a4e-0b7d-4c1e-9a3f-2d5b8e7c1a03`)).status).toBe(429);
  });

  it("takes the address the platform appended, not one the client wrote first", async () => {
    const { deps, log } = fakeDeps();
    const spoofed = (n: number) => request({ songId: SONG, turnstileToken: "pass" }, { cookie: "", "x-forwarded-for": `10.0.0.${n}, 203.0.113.7` });
    for (let n = 0; n < 3; n++) expect((await runPublicAction(spoofed(n), spec, deps, ok)).status).toBe(200);
    // A new device and a new first entry every time: the IP limit still applies.
    expect((await runPublicAction(spoofed(9), spec, deps, ok)).status).toBe(429);
    expect(new Set(log.map((r) => r.ip)).size).toBe(1);
  });

  it("refuses a body over 8 kB by its declared length or as it streams", async () => {
    const { deps } = fakeDeps();
    const big = new Request("http://localhost/api/x", { method: "POST", body: "x".repeat(9000), headers: { "content-length": "9000" } });
    expect((await runPublicAction(big, spec, deps, ok)).status).toBe(413);
    // Multi-byte text: 3000 characters, 9000 bytes.
    const wide = new Request("http://localhost/api/x", { method: "POST", body: JSON.stringify({ songId: "€".repeat(3000) }) });
    expect((await runPublicAction(wide, spec, deps, ok)).status).toBe(413);
  });

  it("does not count a refusal of what was typed against the limit; other refusals count", async () => {
    const { deps, log } = fakeDeps();
    const refuse = (status: number) => runPublicAction(request({ songId: SONG, turnstileToken: "pass" }), spec, deps, async () => {
      throw new PublicActionError(status, "nope");
    });
    for (let n = 0; n < 4; n++) expect((await refuse(400)).status).toBe(400);
    expect(log).toHaveLength(0);
    expect((await refuse(409)).status).toBe(409);
    expect(log).toHaveLength(1);
  });

  it("5. turns a handler refusal into its status and message key", async () => {
    const { deps } = fakeDeps();
    const res = await runPublicAction(request({ songId: SONG, turnstileToken: "pass" }), spec, deps, async () => {
      throw new PublicActionError(409, "already_voted");
    });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "already_voted" });
  });
});
