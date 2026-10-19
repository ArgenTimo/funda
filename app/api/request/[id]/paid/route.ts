import { z } from "zod";

import { runPublicAction } from "@/lib/public-action";
import { getDb } from "@/server/db";
import { LIMITS, publicDeps } from "@/server/public-deps";
import { claimRequestPaid } from "@/server/services/listener-requests";

// "I sent it" for an accepted request (docs/05): `paid_claimed`, for the artist to confirm.
const schema = z.object({ token: z.string().min(20).max(100) }).strict();

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return runPublicAction(req, { kind: "request_paid", schema, limits: LIMITS.requestPaid }, publicDeps(), async (input) => ({
    body: await claimRequestPaid(getDb(), id, input.token),
  }));
}
