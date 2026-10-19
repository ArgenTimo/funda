import { describe, expect, it } from "vitest";

import { deviceIdFrom, hashDevice, hashIp } from "./device";

const SALT = "x".repeat(32);

describe("device id", () => {
  it("keeps a valid id from the cookie and replaces anything else", () => {
    const id = "6f1c2a4e-0b7d-4c1e-9a3f-2d5b8e7c1a01";
    expect(deviceIdFrom(id)).toEqual({ id, isNew: false });
    for (const bad of [undefined, "", "not-a-uuid", `${id}x`]) {
      const fresh = deviceIdFrom(bad);
      expect(fresh.isNew).toBe(true);
      expect(fresh.id).not.toBe(bad);
    }
  });

  it("stores only a salted hash, different for devices and for IPs", () => {
    const hash = hashDevice("abc", SALT);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashDevice("abc", SALT)).toBe(hash);
    expect(hashDevice("abc", "y".repeat(32))).not.toBe(hash);
    expect(hashIp("abc", SALT)).not.toBe(hash);
  });

  it("refuses a short salt", () => {
    expect(() => hashDevice("abc", "short")).toThrow();
  });
});
