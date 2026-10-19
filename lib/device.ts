import { createHash, randomUUID } from "node:crypto";

// The listener's device (anonymous-public-actions skill): a random id in a first-party cookie, stored
// only as sha256(id + DEVICE_HASH_SALT). No fingerprinting; clearing cookies makes a new device,
// and the unique constraints and rate limits are the backstop.

export const DEVICE_COOKIE = "funda_device";
export const DEVICE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** The device id from the cookie, or a new one (and whether it must be set on the response). */
export function deviceIdFrom(cookieValue: string | undefined): { id: string; isNew: boolean } {
  if (cookieValue && UUID.test(cookieValue)) return { id: cookieValue, isNew: false };
  return { id: randomUUID(), isNew: true };
}

export function hashDevice(id: string, salt: string): string {
  if (salt.length < 32) throw new Error("DEVICE_HASH_SALT must be at least 32 characters");
  return createHash("sha256").update(`${id}${salt}`).digest("hex");
}

/** An IP is kept only as a salted hash too, for the per-IP limit. */
export function hashIp(ip: string, salt: string): string {
  return createHash("sha256").update(`ip:${ip}${salt}`).digest("hex");
}
