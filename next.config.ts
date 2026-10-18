import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { lanAddresses } from "./scripts/lib/lan";

const withNextIntl = createNextIntlPlugin("./lib/i18n/request.ts");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Agent instructions live in CLAUDE.md; stop `next dev` from writing its own AGENTS.md.
  agentRules: false,
  // `pnpm dev:lan`: let a phone on the same Wi-Fi load the dev server's scripts.
  allowedDevOrigins: lanAddresses(),
};

export default withNextIntl(nextConfig);
