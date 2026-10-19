import { z } from "zod";

import { runPublicAction } from "@/lib/public-action";
import { getDb } from "@/server/db";
import { LIMITS, publicDeps } from "@/server/public-deps";
import { castVote } from "@/server/services/listener";

// "I want this" (docs/04): one vote per song per show per device; the unique index decides.
const schema = z.object({ songId: z.string().uuid() }).strict();

export async function POST(req: Request, { params }: { params: Promise<{ performanceId: string }> }) {
  const { performanceId } = await params;
  if (!z.string().uuid().safeParse(performanceId).success) return Response.json({ error: "not_found" }, { status: 404 });
  return runPublicAction(req, { kind: "vote", schema, limits: LIMITS.vote }, publicDeps(), async (input, caller) => ({
    body: await castVote(getDb(), performanceId, input.songId, caller.deviceHash),
  }));
}
