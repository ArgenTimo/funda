import { runPublicAction } from "@/lib/public-action";
import { getDb } from "@/server/db";
import { LIMITS, publicDeps } from "@/server/public-deps";
import { createEventRequest, eventInput } from "@/server/services/booking";

// Someone invites the artist to a private event (docs/04), without an account.
export async function POST(req: Request) {
  return runPublicAction(req, { kind: "event", schema: eventInput, limits: LIMITS.event }, publicDeps(), async (input, caller) => ({
    status: 201,
    body: await createEventRequest(getDb(), input, caller.deviceHash, new Date()),
  }));
}
