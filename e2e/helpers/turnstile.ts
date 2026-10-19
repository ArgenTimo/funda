// Cloudflare's published dummy response: the local stack runs Turnstile's always-pass test keys
// (docs/08), which accept exactly this value. Not a credential.
export const PASSING_CHALLENGE = "XXXX.DUMMY.TOKEN.XXXX";
