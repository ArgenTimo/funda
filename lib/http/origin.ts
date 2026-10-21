import type { NextRequest } from "next/server";

/**
 * The public origin for redirects. Behind Cloud Run the request URL can carry the internal host; the
 * forwarded host is trusted only when it is the configured site, since anyone can send that header.
 */
export function publicOrigin(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-host");
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  if (forwarded && site && new URL(site).host === forwarded) return new URL(site).origin;
  return request.nextUrl.origin;
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** True for an address only this computer can open: a QR made from it works on no phone. */
export function isLoopback(origin: string): boolean {
  return LOOPBACK.has(new URL(origin).hostname);
}

/**
 * The origin a printed QR carries. The configured site, unless that is this computer, as in local
 * development: then the address the dashboard was opened on, so `pnpm dev:lan` makes codes a phone on
 * the same Wi-Fi can scan. Only the signed-in owner sees the result, so the Host header is theirs.
 */
export function qrOrigin(headers: Headers): string {
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  if (site && !isLoopback(site)) return new URL(site).origin;
  const host = headers.get("host");
  if (!host) return site ? new URL(site).origin : "http://localhost:3000";
  const proto = headers.get("x-forwarded-proto") === "https" ? "https" : "http";
  return new URL(`${proto}://${host}`).origin;
}
