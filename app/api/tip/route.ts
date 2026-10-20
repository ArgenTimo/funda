import { runPublicAction } from "@/lib/public-action";
import { getDb } from "@/server/db";
import { LIMITS, publicDeps } from "@/server/public-deps";
import { createTip, tipInput } from "@/server/services/listener";
import { createVenueTip } from "@/server/services/venue-tips";

// "I sent it" from the virtual case (docs/04, docs/05): a claim the artist confirms later, or, from
// the venue's own tip page, one the venue admin confirms. Both share one rate limit.
export async function POST(req: Request) {
  return runPublicAction(req, { kind: "tip", schema: tipInput, limits: LIMITS.tip }, publicDeps(), async (input, caller) => ({
    status: 201,
    body: "venueSlug" in input ? await createVenueTip(getDb(), input, caller.deviceHash, new Date()) : await createTip(getDb(), input, caller.deviceHash, new Date()),
  }));
}
