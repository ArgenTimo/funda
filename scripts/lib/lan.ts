import { networkInterfaces } from "node:os";

/** IPv4 addresses of this machine on the local network, for opening the dev server from a phone. */
export function lanAddresses(): string[] {
  return Object.values(networkInterfaces())
    .flat()
    .filter((info) => info !== undefined && info.family === "IPv4" && !info.internal)
    .map((info) => info!.address);
}
