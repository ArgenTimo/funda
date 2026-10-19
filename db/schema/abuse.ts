import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * One row per anonymous write that passed Turnstile (anonymous-public-actions skill): the rate limits
 * count these, because Cloud Run instances share no memory. Device and IP are salted hashes only.
 */
export const actionLog = pgTable(
  "action_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind").notNull(),
    deviceHash: text("device_hash").notNull(),
    ipHash: text("ip_hash"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("action_log_device_idx").on(t.kind, t.deviceHash, t.createdAt), index("action_log_ip_idx").on(t.kind, t.ipHash, t.createdAt)],
).enableRLS();
