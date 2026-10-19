import { runPublicAction } from "@/lib/public-action";
import { getDb } from "@/server/db";
import { LIMITS, publicDeps } from "@/server/public-deps";
import { createTip, tipInput } from "@/server/services/listener";

// "I sent it" from the virtual case (docs/04, docs/05): a claim the artist confirms later.
export async function POST(req: Request) {
  return runPublicAction(req, { kind: "tip", schema: tipInput, limits: LIMITS.tip }, publicDeps(), async (input, caller) => ({
    status: 201,
    body: await createTip(getDb(), input, caller.deviceHash, new Date()),
  }));
}
