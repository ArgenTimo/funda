import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import type { Db } from "@/db/client";
import { payoutMethod } from "@/db/schema";
import { PAYMENT_LINK_HOSTS, parseAccountDetails, parseLink } from "@/lib/domain/payout-details";
import { NotFoundError, type ArtistActor, type VenueActor } from "./actor";
import { currencyCode, optionalText, parseForm, requiredText, uuid } from "./forms";

// Where listeners send money to this artist, or to this venue (docs/05). The platform only shows these.

/** An artist edits their own details; a venue admin edits the venue's, never the artist's they also are. */
type Owner = ArtistActor | VenueActor;
const ownerOf = (actor: Owner) => ("venueId" in actor ? { kind: "venue" as const, id: actor.venueId } : { kind: "artist" as const, id: actor.artistId });
const owned = (actor: Owner) => {
  const owner = ownerOf(actor);
  return and(eq(payoutMethod.ownerKind, owner.kind), eq(payoutMethod.ownerId, owner.id));
};

export async function listPayoutMethods(db: Db, actor: Owner) {
  return db.select().from(payoutMethod).where(owned(actor)).orderBy(asc(payoutMethod.sort), asc(payoutMethod.createdAt));
}

const methodSchema = z
  .object({
    type: z.enum(["mp_link", "alias_cvu", "paypal", "other"]),
    // Empty means "call it by its type" in the listener's language.
    label: optionalText(80).transform((v) => v ?? ""),
    value: requiredText(300),
    holderName: optionalText(80),
    currency: currencyCode,
  })
  .transform((input, ctx) => {
    // A typo here sends a listener's money nowhere: links must open safely, and an alias or a
    // CBU/CVU must be one a bank would accept.
    if (input.type === "mp_link" || input.type === "paypal") {
      const link = parseLink(input.value, PAYMENT_LINK_HOSTS[input.type]);
      if (link === null) ctx.addIssue({ code: "custom", path: ["value"], message: "link", params: { reason: input.type === "mp_link" ? "mpLink" : "paypalLink" } });
      return { ...input, value: link ?? input.value };
    }
    if (input.type === "alias_cvu") {
      const details = parseAccountDetails(input.value);
      if (!details.ok) {
        ctx.addIssue({ code: "custom", path: ["value"], message: details.reason, params: { reason: details.reason } });
        return input;
      }
      return { ...input, value: details.value };
    }
    return input;
  });

export async function createPayoutMethod(db: Db, actor: Owner, form: FormData) {
  const input = parseForm(methodSchema, form);
  const [{ next } = { next: 1 }] = await db
    .select({ next: sql<number>`coalesce(max(${payoutMethod.sort}), 0)::int + 1` })
    .from(payoutMethod)
    .where(owned(actor));
  const owner = ownerOf(actor);
  await db.insert(payoutMethod).values({ ...input, ownerKind: owner.kind, ownerId: owner.id, sort: next });
}

async function ownedId(id: string) {
  if (!uuid.safeParse(id).success) throw new NotFoundError("payout method");
  return id;
}

export async function updatePayoutMethod(db: Db, actor: Owner, id: string, form: FormData) {
  const input = parseForm(methodSchema, form);
  const rows = await db
    .update(payoutMethod)
    .set(input)
    .where(and(eq(payoutMethod.id, await ownedId(id)), owned(actor)))
    .returning({ id: payoutMethod.id });
  if (rows.length === 0) throw new NotFoundError("payout method");
}

export async function setPayoutMethodEnabled(db: Db, actor: Owner, id: string, enabled: boolean) {
  const rows = await db
    .update(payoutMethod)
    .set({ enabled })
    .where(and(eq(payoutMethod.id, await ownedId(id)), owned(actor)))
    .returning({ id: payoutMethod.id });
  if (rows.length === 0) throw new NotFoundError("payout method");
}

/** Nothing references a payout method, so it can be deleted outright. */
export async function deletePayoutMethod(db: Db, actor: Owner, id: string) {
  const rows = await db
    .delete(payoutMethod)
    .where(and(eq(payoutMethod.id, await ownedId(id)), owned(actor)))
    .returning({ id: payoutMethod.id });
  if (rows.length === 0) throw new NotFoundError("payout method");
}
