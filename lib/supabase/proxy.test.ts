import { NextRequest, NextResponse } from "next/server";
import { describe, expect, it } from "vitest";

import { withFreshSession } from "./proxy";

// The page rendered for a request must see a session the proxy just renewed; otherwise it refreshes
// a second time with a refresh token that was already used.
describe("withFreshSession", () => {
  it("routes with the renewed cookie and hands it to the browser", async () => {
    const request = new NextRequest("http://localhost/es/stage", { headers: { cookie: "sb-auth=old" } });
    let seenByPage: string | null = null;
    const response = await withFreshSession(
      request,
      (req) => {
        seenByPage = new Headers(req.headers).get("cookie");
        return NextResponse.next({ request: { headers: new Headers(req.headers) } });
      },
      async (req) => {
        req.cookies.set("sb-auth", "new");
        return [{ name: "sb-auth", value: "new", options: { httpOnly: true } }];
      },
    );
    expect(seenByPage).toBe("sb-auth=new");
    expect(response.cookies.get("sb-auth")?.value).toBe("new");
  });

  it("changes nothing when the session did not need renewing", async () => {
    const request = new NextRequest("http://localhost/es/dashboard", { headers: { cookie: "sb-auth=current" } });
    const response = await withFreshSession(request, () => NextResponse.next(), async () => []);
    expect(response.cookies.getAll()).toEqual([]);
  });
});
