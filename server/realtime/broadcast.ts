import type { Db } from "@/db/client";
import { supabaseUrl } from "@/lib/supabase/env";
import { getPublicLiveState } from "../services/live-state";

/** The public channel of a show (docs/04): listeners subscribe to it with the anon key. */
export const performanceTopic = (performanceId: string) => `performance:${performanceId}`;

/**
 * Send the show's public state to its Broadcast channel through the Realtime REST endpoint. A
 * failure is logged and swallowed: the live page polls every 15 s, so a lost message only delays it.
 */
export async function broadcastLiveState(db: Db, performanceId: string): Promise<void> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) {
    console.warn("broadcast skipped: SUPABASE_SERVICE_ROLE_KEY is not set");
    return;
  }
  try {
    const payload = await getPublicLiveState(db, performanceId);
    if (!payload) return;
    const response = await fetch(`${supabaseUrl()}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ messages: [{ topic: performanceTopic(performanceId), event: "state", payload }] }),
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) console.warn(`broadcast failed: ${response.status}`);
  } catch (error) {
    console.warn("broadcast failed", error instanceof Error ? error.message : error);
  }
}
