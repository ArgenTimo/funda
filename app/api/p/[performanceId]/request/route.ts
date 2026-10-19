import { z } from "zod";

import { runPublicAction } from "@/lib/public-action";
import { getDb } from "@/server/db";
import { LIMITS, publicDeps } from "@/server/public-deps";
import { createRequest, requestInput } from "@/server/services/listener-requests";

// Request a song (docs/04): a `pending` request and a status token for this device only.
export async function POST(req: Request, { params }: { params: Promise<{ performanceId: string }> }) {
  const { performanceId } = await params;
  if (!z.string().uuid().safeParse(performanceId).success) return Response.json({ error: "not_found" }, { status: 404 });
  return runPublicAction(req, { kind: "request", schema: requestInput, limits: LIMITS.request }, publicDeps(), async (input, caller) => ({
    status: 201,
    body: await createRequest(getDb(), performanceId, input, caller.deviceHash, new Date()),
  }));
}
