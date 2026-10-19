import { runPublicAction } from "@/lib/public-action";
import { getDb } from "@/server/db";
import { LIMITS, publicDeps } from "@/server/public-deps";
import { createReview, reviewInput } from "@/server/services/listener-requests";

// A review (docs/04): during the show and 12 hours after; one per device per show.
export async function POST(req: Request) {
  return runPublicAction(req, { kind: "review", schema: reviewInput, limits: LIMITS.review }, publicDeps(), async (input, caller) => ({
    status: 201,
    body: await createReview(getDb(), input, caller.deviceHash, new Date()),
  }));
}
