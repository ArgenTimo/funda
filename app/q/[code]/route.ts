import { NextResponse, type NextRequest } from "next/server";

import { parseCode } from "@/lib/domain/short-link";
import { publicOrigin } from "@/lib/http/origin";
import { getDb } from "@/server/db";
import { resolveShortLink } from "@/server/services/short-links";

// The address every printed QR carries (docs/01, docs/04). It redirects to a page of this site only,
// without a locale, so the locale middleware answers in the listener's language. The redirect is
// temporary and never cached: where a code leads may change, the card does not.
export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const code = parseCode((await params).code);
  const path = code ? await resolveShortLink(getDb(), code) : null;
  // An unknown code lands on the localized "not found" page instead of a bare error.
  const response = NextResponse.redirect(new URL(path ?? "/link-not-found", publicOrigin(request)), 302);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
