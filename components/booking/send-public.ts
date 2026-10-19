"use client";

import { turnstileToken } from "@/components/live/turnstile";

/**
 * One anonymous write through the public pipeline: a fresh Turnstile token, JSON in, the error key
 * out. Null means it was taken; "offline" means the request never got an answer.
 */
export async function sendPublic(path: string, body: Record<string, unknown>, siteKey: string): Promise<string | null> {
  try {
    const token = await turnstileToken(siteKey);
    const response = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, turnstileToken: token }) });
    if (response.ok) return null;
    const answer = (await response.json().catch(() => ({}))) as { error?: string };
    return answer.error ?? "generic";
  } catch (error) {
    return error instanceof Error && error.message.startsWith("turnstile") ? "turnstile" : "offline";
  }
}

/** Drop empty fields: the routes' schemas are strict and treat "" as a value. */
export function filled(fields: Record<string, string | number | undefined>) {
  return Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined && v !== "" && !(typeof v === "string" && v.trim() === "")).map(([k, v]) => [k, typeof v === "string" ? v.trim() : v]));
}
