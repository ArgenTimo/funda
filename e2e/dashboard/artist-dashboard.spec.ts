// The artist signs in with a magic link and runs the dashboard (docs/07 step 3, docs/01 "Artist —
// dashboard"). One test artist per run, removed afterwards.
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import postgres from "postgres";

import en from "../../messages/en.json" with { type: "json" };
import es from "../../messages/es.json" with { type: "json" };
import { createTestArtist, deleteTestArtist, type TestArtist } from "../helpers/accounts";
import { env } from "../helpers/env";
import { latestSignInLink } from "../helpers/mail";

const d = en.dashboard;
const PRIVATE_LYRICS = `e2e-private-lyrics-${Date.now()}`;

let sql: postgres.Sql;
let artist: TestArtist;
let context: BrowserContext;
let page: Page;

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  sql = postgres(env.databaseUrl, { max: 1, onnotice: () => {} });
  artist = await createTestArtist(sql, "dash");
  context = await browser.newContext();
  page = await context.newPage();
});

test.afterAll(async () => {
  await context?.close();
  if (artist) await deleteTestArtist(sql, artist);
  await sql?.end();
});

/** Click a submit button and wait for its server action to answer, so no check reads a stale page. */
async function submit(button: Locator) {
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), button.click()]);
  await page.waitForLoadState();
}

// Auth sends at most one link per address per second (supabase/config.toml max_frequency); the
// requests below keep that distance, measured on the monotonic clock.
let lastLinkAt = -Infinity;

/** Ask for a sign-in link on `p` and return it from the mail catcher. */
async function requestLink(p: Page, email: string, locale = "en"): Promise<string> {
  const gap = lastLinkAt + 1500 - performance.now();
  if (gap > 0) await p.waitForTimeout(gap);
  const before = new Date(Date.now() - 1000);
  await p.goto(`/${locale}/sign-in`);
  await p.getByLabel(en.signIn.email).fill(email);
  await p.getByRole("button", { name: en.signIn.submit }).click();
  await expect(p.getByRole("main").getByRole("status")).toHaveText(en.signIn.sent);
  lastLinkAt = performance.now();
  return latestSignInLink(email, before);
}

/** Open a <details> section whether or not it starts open (an empty list opens it by itself). */
async function open(summary: string) {
  await page.locator("details").filter({ has: page.getByText(summary, { exact: true }) }).first().evaluate((el) => ((el as HTMLDetailsElement).open = true));
}

async function saved() {
  await expect(page.getByRole("main").getByRole("status")).toHaveText(d.feedback.saved);
}

test("the dashboard is closed without a session", async ({ browser }) => {
  const anonymous = await browser.newContext();
  const other = await anonymous.newPage();
  await other.goto("/en/dashboard/repertoire");
  await expect(other).toHaveURL(/\/en\/sign-in$/);
  await anonymous.close();
});

test("an unknown email gets the same answer and no mail", async ({ browser }) => {
  const anonymous = await browser.newContext();
  const other = await anonymous.newPage();
  const nobody = `nobody-${Date.now()}@funda.example`;
  await other.goto("/en/sign-in");
  await other.getByLabel(en.signIn.email).fill(nobody);
  await other.getByRole("button", { name: en.signIn.submit }).click();
  await expect(other.getByRole("main").getByRole("status")).toHaveText(en.signIn.sent);
  // Nobody registers by asking for a link: no Auth user appears and no mail goes out.
  const users = await sql`select id from auth.users where email = ${nobody}`;
  expect(users).toHaveLength(0);
  const search = await fetch(`${env.mailUrl}/api/v1/search?query=${encodeURIComponent(`to:"${nobody}"`)}`);
  const found = (await search.json()) as { messages?: { To?: { Address: string }[] }[] };
  expect((found.messages ?? []).filter((m) => m.To?.some((to) => to.Address === nobody))).toHaveLength(0);
  await anonymous.close();
});

test("sign in with a magic link", async () => {
  await page.goto(await requestLink(page, artist.email));
  await expect(page).toHaveURL(/\/en\/dashboard$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(d.home.title);
});

test("profile: save and see it after a reload", async () => {
  await page.goto("/en/dashboard/profile");
  await page.getByLabel(d.profile.tagline).fill("Depressive rock in a bass-baritone");
  await page.getByLabel(d.profile.social.instagram).fill("@e2e.artist");
  await submit(page.getByRole("button", { name: d.profile.save }));
  await saved();
  await page.reload();
  await expect(page.getByLabel(d.profile.tagline)).toHaveValue("Depressive rock in a bass-baritone");
  await expect(page.getByLabel(d.profile.social.instagram)).toHaveValue("@e2e.artist");
});

test("profile: the dashboard links to the public profile, which shows what was saved", async () => {
  await sql`update account set modules = ${sql.json({ artist_profile: true })} where id = ${artist.accountId}`;
  await page.goto("/en/dashboard");
  // Live is off for this account: no link to a live page that is not there.
  await expect(page.getByRole("link", { name: d.home.liveLink })).toHaveCount(0);
  await page.getByRole("link", { name: d.home.profileLink, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/en/a/${artist.slug}$`));
  await expect(page.getByText("Depressive rock in a bass-baritone")).toBeVisible();
  await expect(page.getByRole("link", { name: /@e2e\.artist/ })).toHaveAttribute("href", "https://www.instagram.com/e2e.artist");
  await sql`update account set modules = '{}' where id = ${artist.accountId}`;
});

test("profile: a link that is not https is refused with a reason", async () => {
  await page.goto("/en/dashboard/profile");
  // Bypass the browser's own check (pattern) to reach the server's answer.
  await page.locator("main form").evaluate((form) => form.setAttribute("novalidate", ""));
  await page.getByLabel(d.profile.tagline).fill("Typed before the mistake");
  await page.getByLabel(d.profile.photoUrl).fill("http://example.com/photo.jpg");
  await submit(page.getByRole("button", { name: d.profile.save }));
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(d.feedback.errors.photoUrl);
  // What was typed is still there, so fixing it is adding one "s".
  await expect(page.getByLabel(d.profile.photoUrl)).toHaveValue("http://example.com/photo.jpg");
  await expect(page.getByLabel(d.profile.photoUrl)).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel(d.profile.tagline)).toHaveValue("Typed before the mistake");
});

test("rates: a free list, from a thank-you to an Argentine amount; bars see it only when shown", async () => {
  await page.goto("/en/dashboard/rates");
  const add = page.locator("details").filter({ hasText: d.rates.add });
  await open(d.rates.add);
  await add.getByLabel(d.rates.label).fill("Bar night");
  await add.getByLabel(d.rates.kind).selectOption("per_set");
  await add.getByLabel(d.rates.currency).selectOption("ARS");
  // An amount kind without an amount is refused, and what was typed stays.
  await submit(add.getByRole("button", { name: d.rates.addSubmit }));
  await expect(add.getByRole("alert")).toHaveText(d.feedback.errors.amount);
  await expect(add.getByLabel(d.rates.label)).toHaveValue("Bar night");
  await add.getByLabel(d.rates.amount).fill("1.500");
  await submit(add.getByRole("button", { name: d.rates.addSubmit }));
  await saved();

  await open(d.rates.add);
  await add.getByLabel(d.rates.label).fill("Street corner");
  await add.getByLabel(d.rates.kind).selectOption("thanks");
  await submit(add.getByRole("button", { name: d.rates.addSubmit }));
  await saved();

  const [row] = await sql`select rates, visible_to_venues from artist where id = ${artist.artistId}`;
  const items = row!.rates.items as { label: string; kind: string; amount?: number; currency?: string }[];
  expect(items.map(({ label, kind, amount, currency }) => ({ label, kind, amount, currency }))).toEqual([
    { label: "Bar night", kind: "per_set", amount: 150000, currency: "ARS" },
    { label: "Street corner", kind: "thanks", amount: undefined, currency: "ARS" },
  ]);
  expect(row!.visible_to_venues).toBe(false);
  // Shown back as an amount per set, in the page's own number format.
  await expect(page.getByRole("main").getByText(/1,500/)).toBeVisible();

  // Reorder: the street rate goes first.
  await submit(page.getByRole("button", { name: d.rates.moveUp.replace("{label}", "Street corner") }));
  const [moved] = await sql`select rates from artist where id = ${artist.artistId}`;
  expect((moved!.rates.items as { label: string }[]).map((i) => i.label)).toEqual(["Street corner", "Bar night"]);

  // The page has redrawn in the new order (the street rate cannot go higher), so the switch below is
  // not reset by a late refresh.
  await expect(page.getByRole("button", { name: d.rates.moveUp.replace("{label}", "Street corner") })).toBeDisabled();

  // Shown to bars: the switch is the only way into the public view.
  await page.getByLabel(d.rates.visibleToVenues).check();
  await expect(page.getByLabel(d.rates.visibleToVenues)).toBeChecked();
  await submit(page.getByRole("button", { name: d.rates.saveSharing }));
  await saved();
  // The banner may still say "Saved" from the move above: wait for the view itself.
  await expect.poll(async () => (await sql`select rates from public_artist where id = ${artist.artistId}`)[0]?.rates?.items?.length ?? 0).toBe(2);
  const [shown] = await sql`select rates from public_artist where id = ${artist.artistId}`;

  // Edit in place: the line keeps its id and its place.
  const before = (shown!.rates.items as { id: string; label: string }[]).find((i) => i.label === "Bar night")!;
  await open(d.rates.editLabel.replace("{label}", "Bar night"));
  const edit = page.locator("details").filter({ has: page.getByText(d.rates.editLabel.replace("{label}", "Bar night"), { exact: true }) });
  await edit.getByLabel(d.rates.kind).selectOption("per_hour");
  await edit.getByLabel(d.rates.amount).fill("2.000");
  await submit(edit.getByRole("button", { name: d.rates.save }));
  await saved();
  const [edited] = await sql`select rates from artist where id = ${artist.artistId}`;
  expect(edited!.rates.items[1]).toMatchObject({ id: before.id, label: "Bar night", kind: "per_hour", amount: 200000, currency: "ARS" });

  // Delete takes a second tap.
  await open(d.rates.editLabel.replace("{label}", "Bar night"));
  await page.getByRole("button", { name: d.rates.deleteLabel.replace("{label}", "Bar night") }).click();
  await submit(page.getByRole("button", { name: d.rates.deleteConfirm }));
  const [after] = await sql`select rates from artist where id = ${artist.artistId}`;
  expect((after!.rates.items as { label: string }[]).map((i) => i.label)).toEqual(["Street corner"]);
});

test("repertoire: add a song with private lyrics; they stay private", async ({ request }) => {
  await page.goto("/en/dashboard/repertoire");
  await open(d.repertoire.add);
  await page.getByLabel(d.repertoire.songTitle).fill("Enjoy the Silence");
  await page.getByLabel(d.repertoire.originalArtist).fill("Depeche Mode");
  await page.getByLabel(d.repertoire.duration).fill("4:15");
  await page.getByLabel(d.repertoire.lyricsChords).fill(`[Am] Words like violence ${PRIVATE_LYRICS}`);
  // A mistyped duration is refused, and the pasted lyrics survive it.
  await page.locator("details form").evaluate((form) => form.setAttribute("novalidate", ""));
  await page.getByLabel(d.repertoire.duration).fill("4.15");
  await submit(page.getByRole("button", { name: d.repertoire.addSubmit }));
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(d.feedback.errors.duration);
  await expect(page.getByLabel(d.repertoire.lyricsChords)).toHaveValue(`[Am] Words like violence ${PRIVATE_LYRICS}`);
  await page.getByLabel(d.repertoire.duration).fill("4:15");
  await submit(page.getByRole("button", { name: d.repertoire.addSubmit }));
  await saved();

  // Adding a song opens it.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Enjoy the Silence");
  await expect(page.getByLabel(d.repertoire.lyricsChords)).toHaveValue(`[Am] Words like violence ${PRIVATE_LYRICS}`);
  await expect(page.getByLabel(d.repertoire.duration)).toHaveValue("4:15");

  // The public surface has the song but never the lyrics.
  const anon = { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, authorization: `Bearer ${process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY}` };
  const body = await (await request.get(`${env.supabaseUrl}/rest/v1/public_song?artist_id=eq.${artist.artistId}`, { headers: anon })).text();
  expect(body).toContain("Enjoy the Silence");
  expect(body).not.toContain(PRIVATE_LYRICS);
});

test("repertoire: edit a song and reorder", async () => {
  await page.goto("/en/dashboard/repertoire");
  await open(d.repertoire.add);
  await page.getByLabel(d.repertoire.songTitle).fill("Way Down We Go");
  await submit(page.getByRole("button", { name: d.repertoire.addSubmit }));
  await saved();
  await page.getByLabel(d.repertoire.key).fill("Em");
  await submit(page.getByRole("button", { name: d.repertoire.save }));
  await saved();
  const [song] = await sql`select key from song where artist_id = ${artist.artistId} and title = 'Way Down We Go'`;
  expect(song!.key).toBe("Em");

  await page.goto("/en/dashboard/repertoire");
  const titles = () => page.locator("ol > li a > span:first-child").allTextContents();
  expect(await titles()).toEqual(["Enjoy the Silence", "Way Down We Go"]);
  await submit(page.getByRole("button", { name: d.repertoire.moveUp.replace("{title}", "Way Down We Go") }));
  await saved();
  expect(await titles()).toEqual(["Way Down We Go", "Enjoy the Silence"]);
});

test("repertoire: a removed song leaves the public list and can come back", async ({ request }) => {
  await page.goto("/en/dashboard/repertoire");
  await submit(page.getByRole("button", { name: d.repertoire.archiveLabel.replace("{title}", "Enjoy the Silence") }));
  await saved();
  await expect(page.getByRole("heading", { name: d.repertoire.archived })).toBeVisible();
  const anon = { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! };
  const rows = (await (await request.get(`${env.supabaseUrl}/rest/v1/public_song?artist_id=eq.${artist.artistId}`, { headers: anon })).json()) as { title: string }[];
  expect(rows.map((r) => r.title)).toEqual(["Way Down We Go"]);
  await submit(page.getByRole("button", { name: d.repertoire.restoreLabel.replace("{title}", "Enjoy the Silence") }));
  await saved();
  await expect(page.getByRole("link", { name: /Enjoy the Silence/ })).toBeVisible();
});

test("payout methods: a friend's CBU is checked, named, listed and can be turned off", async () => {
  await page.goto("/en/dashboard/payouts");
  const add = page.locator("details").filter({ hasText: d.payouts.add });
  await add.getByLabel(d.payouts.type).selectOption("alias_cvu");
  await add.getByLabel(d.payouts.holderName).fill("Ana Pérez");
  // One digit off: the bank would refuse it, so Funda does too, and keeps what was typed.
  await add.getByLabel(d.payouts.value).fill("2850590 9 40090418135202");
  await submit(add.getByRole("button", { name: d.payouts.addSubmit }));
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(d.feedback.errors.cbu);
  await expect(add.getByLabel(d.payouts.holderName)).toHaveValue("Ana Pérez");

  await add.getByLabel(d.payouts.value).fill("2850590 9 40090418135201");
  await submit(add.getByRole("button", { name: d.payouts.addSubmit }));
  await saved();
  const [method] = await sql`select type, label, value, holder_name from payout_method where owner_id = ${artist.artistId}`;
  expect(method).toEqual({ type: "alias_cvu", label: "", value: "2850590940090418135201", holder_name: "Ana Pérez" });
  // No name given: it is called by its type.
  const typeName = d.payouts.types.alias_cvu;
  await expect(page.getByRole("listitem").filter({ hasText: typeName }).getByText("2850590940090418135201 · Ana Pérez")).toBeVisible();

  await submit(page.getByRole("button", { name: d.payouts.disableLabel.replace("{label}", typeName) }));
  await saved();
  await expect(page.getByText(d.payouts.off)).toBeVisible();

  const item = page.getByRole("listitem").filter({ hasText: typeName });
  await open(d.payouts.editLabel.replace("{label}", typeName));
  await item.getByLabel(d.payouts.label).fill("Cuenta de Ana");
  await submit(item.getByRole("button", { name: d.payouts.save }));
  await saved();
  await expect(page.getByRole("listitem").filter({ hasText: "Cuenta de Ana" })).toBeVisible();

  // Deleting takes a second tap.
  await open(d.payouts.editLabel.replace("{label}", "Cuenta de Ana"));
  await page.getByRole("button", { name: d.payouts.deleteLabel.replace("{label}", "Cuenta de Ana") }).click();
  await submit(page.getByRole("button", { name: d.payouts.deleteConfirm }));
  await saved();
  expect(await sql`select id from payout_method where owner_id = ${artist.artistId}`).toHaveLength(0);
});

test("payout methods: a Mercado Pago link pasted without https:// is completed; an alias is checked", async () => {
  await page.goto("/en/dashboard/payouts");
  const add = page.locator("details").filter({ hasText: d.payouts.add });
  await open(d.payouts.add);
  await add.getByLabel(d.payouts.type).selectOption("mp_link");
  // An alias typed under "Mercado Pago link" would be a link to nowhere.
  await add.getByLabel(d.payouts.value).fill("juan.musico.mp");
  await submit(add.getByRole("button", { name: d.payouts.addSubmit }));
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(d.feedback.errors.mpLink);
  await add.getByLabel(d.payouts.value).fill("link.mercadopago.com.ar/friend");
  await submit(add.getByRole("button", { name: d.payouts.addSubmit }));
  await saved();
  await open(d.payouts.add);
  await add.getByLabel(d.payouts.type).selectOption("alias_cvu");
  await add.getByLabel(d.payouts.value).fill("mi alias");
  await submit(add.getByRole("button", { name: d.payouts.addSubmit }));
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(d.feedback.errors.alias);
  // The "Saved." of the previous post does not stay next to the refusal.
  await expect(page.getByRole("main").getByRole("status")).toBeHidden();
  await add.getByLabel(d.payouts.value).fill("Tsima.Guitarra");
  await submit(add.getByRole("button", { name: d.payouts.addSubmit }));
  await saved();
  const rows = await sql`select value from payout_method where owner_id = ${artist.artistId} order by sort`;
  expect(rows.map((r) => r.value)).toEqual(["https://link.mercadopago.com.ar/friend", "tsima.guitarra"]);
  await sql`delete from payout_method where owner_id = ${artist.artistId}`;
});

test("schedule: add a show, then cancel it", async () => {
  await page.goto("/en/dashboard/schedule");
  const add = page.locator("details").filter({ hasText: d.schedule.add });
  await add.getByLabel(d.schedule.startsAt).fill("2020-01-01T21:00");
  await submit(add.getByRole("button", { name: d.schedule.addSubmit }));
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(d.feedback.errors.startsInPast);

  await add.getByLabel(d.schedule.venue).selectOption({ label: "Sample Bar Centre" });
  await add.getByLabel(d.schedule.startsAt).fill("2030-05-10T21:00");
  await add.getByLabel(d.schedule.endsAt).fill("2030-05-10T20:00");
  await submit(add.getByRole("button", { name: d.schedule.addSubmit }));
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(d.feedback.errors.endsAt);

  await add.getByLabel(d.schedule.venue).selectOption({ label: "Sample Bar Centre" });
  await add.getByLabel(d.schedule.startsAt).fill("2030-05-10T21:00");
  await add.getByLabel(d.schedule.endsAt).fill("2030-05-10T23:30");
  await submit(add.getByRole("button", { name: d.schedule.addSubmit }));
  await saved();
  const [show] = await sql`select starts_at, status from performance where artist_id = ${artist.artistId}`;
  // 21:00 in Salta is 00:00 UTC the next day.
  expect((show!.starts_at as Date).toISOString()).toBe("2030-05-11T00:00:00.000Z");
  expect(show!.status).toBe("scheduled");

  await open(d.schedule.edit);
  const edit = page.locator("details").filter({ has: page.getByText(d.schedule.edit, { exact: true }) });
  await edit.getByLabel(d.schedule.startsAt).fill("2030-05-10T22:00");
  await submit(edit.getByRole("button", { name: d.schedule.save }));
  await saved();
  const [moved] = await sql`select starts_at from performance where artist_id = ${artist.artistId}`;
  expect((moved!.starts_at as Date).toISOString()).toBe("2030-05-11T01:00:00.000Z");

  // The button names the show it cancels, before and after the first tap.
  await page.getByRole("button", { name: /^Cancel .*Sample Bar Centre/ }).click();
  await submit(page.getByRole("button", { name: /^Tap again to cancel .*Sample Bar Centre/ }));
  await saved();
  await expect(page.getByRole("heading", { name: d.schedule.past })).toBeVisible();
  const [after] = await sql`select status from performance where artist_id = ${artist.artistId}`;
  expect(after!.status).toBe("cancelled");
});

test("availability: a weekly slot past midnight, then delete it", async () => {
  await page.goto("/en/dashboard/availability");
  await page.getByLabel(d.availability.modes.weekly).check();
  await page.getByLabel(d.availability.weekday).selectOption({ label: "Tuesday" });
  await page.getByLabel(d.availability.from).fill("21:00");
  await page.getByLabel(d.availability.to).fill("02:00");
  await submit(page.getByRole("button", { name: d.availability.addSubmit }));
  await saved();
  const [slot] = await sql`select starts_at, ends_at, recurring_rule from availability_slot where artist_id = ${artist.artistId}`;
  expect(slot!.recurring_rule).toBe("FREQ=WEEKLY");
  expect(((slot!.ends_at as Date).getTime() - (slot!.starts_at as Date).getTime()) / 3_600_000).toBe(5);
  const row = page.getByRole("listitem").filter({ hasText: /Tuesday/ });
  await expect(row).toBeVisible();

  await row.getByRole("button").click();
  await submit(page.getByRole("button", { name: d.availability.deleteConfirm }));
  await saved();
  await expect(page.getByRole("listitem").filter({ hasText: /Tuesday/ })).toHaveCount(0);
  expect(await sql`select id from availability_slot where artist_id = ${artist.artistId}`).toHaveLength(0);
});

test("a disabled account is signed out and told why", async ({ browser }) => {
  const fresh = await browser.newContext();
  const other = await fresh.newPage();
  await other.goto(await requestLink(other, artist.email));
  await expect(other).toHaveURL(/\/dashboard$/);

  await sql`update account set disabled_at = now() where id = ${artist.accountId}`;
  try {
    await other.goto("/es/dashboard");
    await expect(other).toHaveURL(/\/es\/sign-in\?error=no_access$/);
    await expect(other.getByRole("main").getByRole("alert")).toHaveText(es.signIn.errors.no_access);
    // The session is gone: the next visit is a plain sign-in, not a loop.
    await other.goto("/es/dashboard");
    await expect(other).toHaveURL(/\/es\/sign-in$/);
  } finally {
    await sql`update account set disabled_at = null where id = ${artist.accountId}`;
    await fresh.close();
  }
});

test("settings: Spanish and a module turned off stick to the account", async () => {
  await page.goto("/en/dashboard/settings");
  await page.getByLabel(d.settings.language).selectOption("es");
  await page.getByLabel(en.theme.label).selectOption("dark");
  await page.getByLabel(d.settings.moduleNames.live).check();
  await page.getByLabel(d.settings.moduleNames.tips).uncheck();
  await submit(page.getByRole("button", { name: d.settings.save }));
  await expect(page).toHaveURL(/\/es\/dashboard\/settings\?status=saved$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(es.dashboard.settings.title);
  const [row] = await sql`select locale, modules from account where id = ${artist.accountId}`;
  expect(row!.locale).toBe("es");
  expect(row!.modules).toMatchObject({ live: true, tips: false });
  expect((await sql`select theme from account where id = ${artist.accountId}`)[0]!.theme).toBe("dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  // Tips off and requests off: the payout methods section leaves the menu.
  await expect(page.getByRole("navigation").getByRole("link", { name: es.dashboard.sections.payouts })).toHaveCount(0);
});

test("a fresh sign-in on another browser brings back the account's language and theme", async ({ browser }) => {
  const fresh = await browser.newContext({ locale: "en-US" });
  const other = await fresh.newPage();
  await other.goto(await requestLink(other, artist.email));
  await expect(other).toHaveURL(/\/es\/dashboard$/);
  await expect(other.locator("html")).toHaveAttribute("data-theme", "dark");
  await fresh.close();
});

test("a working session is never signed out by the no-access address", async () => {
  // Any page could point at it (an <img>, a link): it must not end a valid artist's session.
  await page.goto("/es/sign-in/no-access");
  await expect(page).toHaveURL(/\/es\/dashboard$/);
  await page.goto("/es/dashboard/profile");
  await expect(page).toHaveURL(/\/es\/dashboard\/profile$/);
});

test("sign out closes the dashboard again", async () => {
  await page.goto("/es/dashboard");
  await submit(page.getByRole("button", { name: es.dashboard.signOut }));
  await expect(page).toHaveURL(/\/es$/);
  await page.goto("/es/dashboard");
  await expect(page).toHaveURL(/\/es\/sign-in$/);
});
