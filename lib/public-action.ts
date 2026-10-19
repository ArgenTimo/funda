import type { z } from "zod";

import { DEVICE_COOKIE, DEVICE_COOKIE_MAX_AGE, deviceIdFrom, hashDevice, hashIp } from "./device";
import type { TurnstileCheck } from "./turnstile";

// The one pipeline every anonymous write goes through (anonymous-public-actions skill), in this order:
// 1 validate, 2 Turnstile, 3 device id, 4 rate limit, 5 the handler's own write. Errors are message
// keys the page translates; responses never carry another listener's data.

/** A refusal with its HTTP status and the message key the page shows. */
export class PublicActionError extends Error {
  constructor(
    readonly status: number,
    readonly key: string,
  ) {
    super(key);
    this.name = "PublicActionError";
  }
}

export type Limits = { perDeviceHour: number; perIpHour: number };

export type PipelineDeps = {
  verifyTurnstile: TurnstileCheck;
  /** Writes this device or IP made of `kind` since `since`. */
  countRecent: (kind: string, by: "device" | "ip", hash: string, since: Date) => Promise<number>;
  record: (kind: string, deviceHash: string, ipHash: string | null) => Promise<void>;
  salt: string;
  now: () => Date;
};

export type Caller = { deviceHash: string };

const MAX_BODY_BYTES = 8 * 1024;

function cookieValue(header: string | null, name: string): string | undefined {
  for (const part of (header ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return undefined;
}

/**
 * The client address as the platform saw it. Google's front end appends the address it received to
 * whatever x-forwarded-for the client sent, so the trustworthy entry is counted from the right:
 * `TRUSTED_PROXY_HOPS` (default 1, Cloud Run without a load balancer) entries from the end.
 */
export function clientIp(req: Request, hops = trustedHops()): string | null {
  const entries = (req.headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean);
  return entries[entries.length - Math.max(1, hops)] ?? null;
}

/** A missing or malformed setting means one hop, never "no IP" (which would switch the limit off). */
function trustedHops(): number {
  const raw = (process.env.TRUSTED_PROXY_HOPS ?? "").trim();
  return /^[1-9]\d?$/.test(raw) ? Number(raw) : 1;
}

/** The body as text, refused past `max` bytes without reading the rest. */
async function readBounded(req: Request, max: number): Promise<string | null> {
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > max) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

export async function runPublicAction<S extends z.ZodType>(
  req: Request,
  spec: { kind: string; schema: S; limits: Limits },
  deps: PipelineDeps,
  work: (input: z.infer<S>, caller: Caller) => Promise<{ status?: number; body: unknown }>,
): Promise<Response> {
  // 1. Validate: a bounded JSON body that matches the schema exactly.
  const raw = await readBounded(req, MAX_BODY_BYTES);
  if (raw === null) return json({ error: "invalid" }, 413);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return json({ error: "invalid" }, 400);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return json({ error: "invalid" }, 400);
  const fields = { ...(parsed as Record<string, unknown>) };
  const token = fields.turnstileToken;
  delete fields.turnstileToken;
  const input = spec.schema.safeParse(fields);
  if (!input.success) return json({ error: "invalid", field: String(input.error.issues[0]?.path[0] ?? "") }, 400);

  // 2. A human, not a script.
  const ip = clientIp(req);
  if (typeof token !== "string" || !(await deps.verifyTurnstile(token, ip))) return json({ error: "turnstile" }, 403);

  // 3. The device, from its random first-party cookie; only the hash goes further.
  const device = deviceIdFrom(cookieValue(req.headers.get("cookie"), DEVICE_COOKIE));
  const deviceHash = hashDevice(device.id, deps.salt);
  const ipHash = ip ? hashIp(ip, deps.salt) : null;

  // 4. Rate limits, counted from the log: instances share no memory.
  const since = new Date(deps.now().getTime() - 60 * 60 * 1000);
  const tooMany =
    (await deps.countRecent(spec.kind, "device", deviceHash, since)) >= spec.limits.perDeviceHour ||
    (ipHash !== null && (await deps.countRecent(spec.kind, "ip", ipHash, since)) >= spec.limits.perIpHour);
  let response: Response;
  if (tooMany) {
    response = json({ error: "rate_limited" }, 429);
  } else {
    // 5. The handler's own write. A refusal of what the person typed (400: a date gone by, an amount
    // under the minimum) does not use up the limit: a bar owner who fixes a date three times has not
    // sent anything yet. Every other answer counts.
    let counts = true;
    try {
      const result = await work(input.data, { deviceHash });
      response = json(result.body, result.status ?? 200);
    } catch (error) {
      if (!(error instanceof PublicActionError)) throw error;
      response = json({ error: error.key }, error.status);
      counts = error.status !== 400;
    }
    if (counts) await deps.record(spec.kind, deviceHash, ipHash);
  }
  if (device.isNew) {
    response.headers.append(
      "set-cookie",
      `${DEVICE_COOKIE}=${device.id}; Path=/; Max-Age=${DEVICE_COOKIE_MAX_AGE}; HttpOnly; SameSite=Lax${process.env.NODE_ENV === "production" ? "; Secure" : ""}`,
    );
  }
  return response;
}
