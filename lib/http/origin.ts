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
