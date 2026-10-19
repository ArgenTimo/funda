// Signing a test artist in through the real magic-link path (Auth + the local mail catcher).
import { expect, type Page } from "@playwright/test";

import en from "../../messages/en.json" with { type: "json" };
import { latestSignInLink } from "./mail";

/** Ask for a link on `page`, open it, and land on the dashboard (a venue admin lands on the venue's). */
export async function signIn(page: Page, email: string, landing: RegExp = /\/en\/dashboard$/) {
  const before = new Date(Date.now() - 1000);
  await page.goto("/en/sign-in");
  await page.getByLabel(en.signIn.email).fill(email);
  await page.getByRole("button", { name: en.signIn.submit }).click();
  await expect(page.getByRole("main").getByRole("status")).toHaveText(en.signIn.sent);
  await page.goto(await latestSignInLink(email, before));
  await expect(page).toHaveURL(landing);
}
