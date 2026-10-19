// The Supabase address a browser can reach. Locally the stack listens on every interface but is
// configured as 127.0.0.1, which a phone on the same Wi-Fi (`pnpm dev:lan`) cannot reach: there the
// page's own host is used instead. A real domain is left alone.
const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

export function browserSupabaseUrl(configured: string, pageHost: string | null): string {
  let url: URL;
  try {
    url = new URL(configured);
  } catch {
    return configured;
  }
  const host = pageHost?.split(":")[0]?.trim();
  if (!host || !LOOPBACK.has(url.hostname) || LOOPBACK.has(host)) return configured;
  // Only a private-network address: this is for a laptop and a phone on one Wi-Fi.
  if (!/^(10\.\d{1,3}|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}$/.test(host)) return configured;
  url.hostname = host;
  return url.toString().replace(/\/$/, "");
}
