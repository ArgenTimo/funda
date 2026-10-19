import { z } from "zod";

import { getDb } from "@/server/db";
import { getPublicLiveState } from "@/server/services/live-state";

// The live page's polling fallback (docs/02): the same payload as the Broadcast channel, from the
// public views only.
export async function GET(_req: Request, { params }: { params: Promise<{ performanceId: string }> }) {
  const { performanceId } = await params;
  const state = z.string().uuid().safeParse(performanceId).success ? await getPublicLiveState(getDb(), performanceId) : null;
  if (!state) return Response.json({ error: "not_found" }, { status: 404, headers: { "cache-control": "no-store" } });
  return Response.json(state, { headers: { "cache-control": "no-store" } });
}
