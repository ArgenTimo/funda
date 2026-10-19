import { runPublicAction } from "@/lib/public-action";
import { getDb } from "@/server/db";
import { LIMITS, publicDeps } from "@/server/public-deps";
import { bookingInput, createBookingRequest } from "@/server/services/booking";

// A bar asks the artist for a date (docs/04), from the booking page, without an account.
export async function POST(req: Request) {
  return runPublicAction(req, { kind: "booking", schema: bookingInput, limits: LIMITS.booking }, publicDeps(), async (input, caller) => ({
    status: 201,
    body: await createBookingRequest(getDb(), input, caller.deviceHash, new Date()),
  }));
}
