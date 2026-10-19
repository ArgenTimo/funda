import { and, eq, gte, sql } from "drizzle-orm";

import { actionLog } from "@/db/schema";
import type { PipelineDeps } from "@/lib/public-action";
import { verifyTurnstile } from "@/lib/turnstile";
import { getDb } from "./db";

/** The pipeline's real dependencies: Cloudflare, the action log in Postgres, the salt. */
export function publicDeps(): PipelineDeps {
  const salt = process.env.DEVICE_HASH_SALT;
  if (!salt) throw new Error("DEVICE_HASH_SALT is not set");
  const db = getDb();
  return {
    verifyTurnstile,
    countRecent: async (kind, by, hash, since) => {
      const column = by === "device" ? actionLog.deviceHash : actionLog.ipHash;
      const [row] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(actionLog)
        .where(and(eq(actionLog.kind, kind), eq(column, hash), gte(actionLog.createdAt, since)));
      return row?.n ?? 0;
    },
    record: async (kind, deviceHash, ipHash) => {
      await db.insert(actionLog).values({ kind, deviceHash, ipHash });
    },
    salt,
    now: () => new Date(),
  };
}

/** Limits per hour (docs/02 "Abuse protection"). */
export const LIMITS = {
  vote: { perDeviceHour: 60, perIpHour: 600 },
  tip: { perDeviceHour: 10, perIpHour: 60 },
  request: { perDeviceHour: 3, perIpHour: 30 },
  requestPaid: { perDeviceHour: 20, perIpHour: 200 },
  review: { perDeviceHour: 5, perIpHour: 50 },
  booking: { perDeviceHour: 3, perIpHour: 20 },
  event: { perDeviceHour: 3, perIpHour: 20 },
} as const;
