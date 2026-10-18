// Magic links from the local stack's mail catcher (Mailpit).
import { expect } from "@playwright/test";

import { env } from "./env";

type Summary = { ID: string; Created: string; To?: { Address: string }[] };

export async function latestSignInLink(email: string, after: Date): Promise<string> {
  let link: string | undefined;
  await expect
    .poll(
      async () => {
        const search = await fetch(`${env.mailUrl}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`);
        const { messages = [] } = (await search.json()) as { messages?: Summary[] };
        // Mailpit's search is fuzzy: keep only mail to exactly this address.
        const fresh = messages
          .filter((m) => new Date(m.Created) >= after && m.To?.some((to) => to.Address.toLowerCase() === email.toLowerCase()))
          .sort((a, b) => b.Created.localeCompare(a.Created));
        if (!fresh[0]) return undefined;
        const message = (await (await fetch(`${env.mailUrl}/api/v1/message/${fresh[0].ID}`)).json()) as { Text?: string; HTML?: string };
        const body = `${message.Text ?? ""} ${message.HTML ?? ""}`;
        link = body.match(/https?:\/\/[^\s"'<>]+\/auth\/v1\/verify[^\s"'<>]*/)?.[0]?.replace(/&amp;/g, "&");
        return link;
      },
      { timeout: 15_000, message: `no sign-in email for ${email}` },
    )
    .toBeTruthy();
  return link!;
}
