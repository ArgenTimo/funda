// Cloudflare Turnstile, checked on the server for every anonymous write (anonymous-public-actions
// skill). Locally and in CI the published test keys are in place: the always-pass pair by default.

const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export type TurnstileCheck = (token: string, ip: string | null) => Promise<boolean>;

export const verifyTurnstile: TurnstileCheck = async (token, ip) => {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret || !token || token.length > 2048) return false;
  const body = new URLSearchParams({ secret, response: token });
  if (ip) body.set("remoteip", ip);
  try {
    const response = await fetch(SITEVERIFY, { method: "POST", body, signal: AbortSignal.timeout(5000) });
    if (!response.ok) return false;
    const result = (await response.json()) as { success?: boolean };
    return result.success === true;
  } catch {
    return false;
  }
};
