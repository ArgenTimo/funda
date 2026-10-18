// `pnpm dev:lan` — the dev server, reachable from a phone on the same Wi-Fi.
import { spawn } from "node:child_process";

import { lanAddresses } from "./lib/lan";

const port = process.env.PORT ?? "3000";
const addresses = lanAddresses();

if (addresses.length === 0) {
  console.log("No local network address found; is this machine on Wi-Fi?");
} else {
  console.log("Open on your phone (same Wi-Fi):");
  for (const address of addresses) console.log(`  http://${address}:${port}/es`);
}

const child = spawn("next", ["dev", "--hostname", "0.0.0.0", "--port", port], { stdio: "inherit" });
child.on("exit", (code) => process.exit(code ?? 0));
