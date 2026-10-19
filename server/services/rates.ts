import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { z } from "zod";

import type { Db } from "@/db/client";
import { artist, type ArtistRates } from "@/db/schema";
import { isCurrency } from "@/lib/domain/currency";
import { MAX_RATE_ITEMS, moveItem, rateKinds, rateNeedsAmount, type RateItem } from "@/lib/domain/rates";
import { NotFoundError, type ArtistActor } from "./actor";
import { amountIn, checkbox, currencyCode, FormError, optionalText, parseForm, requiredText, uuid } from "./forms";

// The artist's free list of rates (docs/01, docs/08). The list lives in `artist.rates`; every change
// reads and writes it under a row lock so two quick taps cannot lose one another's edit.

export function rateItems(rates: ArtistRates): RateItem[] {
  return rates.items ?? [];
}

async function changeRates(db: Db, actor: ArtistActor, change: (rates: ArtistRates) => ArtistRates) {
  await db.transaction(async (tx) => {
    const [row] = await tx.select({ rates: artist.rates }).from(artist).where(eq(artist.id, actor.artistId)).for("update");
    if (!row) throw new NotFoundError("artist");
    await tx.update(artist).set({ rates: change(row.rates) }).where(eq(artist.id, actor.artistId));
  });
}

const itemSchema = z.object({
  label: requiredText(60),
  kind: z.enum(rateKinds),
  amount: z.string().optional(),
  currency: z.string().optional(),
  note: optionalText(200),
});

function parseItem(form: FormData, id: string): RateItem {
  let input: z.infer<typeof itemSchema>;
  try {
    input = parseForm(itemSchema, form);
  } catch (error) {
    // The payout form has a "label" too; a rate's own message says what a rate label is.
    if (error instanceof FormError && error.field === "label") throw new FormError("label", "rateLabel");
    throw error;
  }
  const item: RateItem = { id, label: input.label, kind: input.kind };
  if (rateNeedsAmount(input.kind)) {
    const currency = currencyCode.safeParse(input.currency ?? "");
    if (!currency.success) throw new FormError("currency");
    const amount = amountIn(currency.data, input.amount, "amount");
    if (amount === null || amount <= 0) throw new FormError("amount");
    item.amount = amount;
    item.currency = currency.data;
  } else if (input.currency && isCurrency(input.currency)) {
    // Kept so switching back to an amount starts from the same currency.
    item.currency = input.currency;
  }
  if (input.note) item.note = input.note;
  return item;
}

function itemId(form: FormData): string {
  const id = String(form.get("id") ?? "");
  if (!uuid.safeParse(id).success) throw new NotFoundError("rate");
  return id;
}

function requireItem(items: RateItem[], id: string) {
  if (!items.some((item) => item.id === id)) throw new NotFoundError("rate");
}

export async function addRate(db: Db, actor: ArtistActor, form: FormData) {
  const item = parseItem(form, randomUUID());
  await changeRates(db, actor, (rates) => {
    const items = rateItems(rates);
    if (items.length >= MAX_RATE_ITEMS) throw new FormError("tooManyRates");
    return { ...rates, items: [...items, item] };
  });
}

export async function updateRate(db: Db, actor: ArtistActor, form: FormData) {
  const id = itemId(form);
  const item = parseItem(form, id);
  await changeRates(db, actor, (rates) => {
    const items = rateItems(rates);
    requireItem(items, id);
    return { ...rates, items: items.map((existing) => (existing.id === id ? item : existing)) };
  });
}

export async function deleteRate(db: Db, actor: ArtistActor, form: FormData) {
  const id = itemId(form);
  await changeRates(db, actor, (rates) => {
    const items = rateItems(rates);
    requireItem(items, id);
    return { ...rates, items: items.filter((item) => item.id !== id) };
  });
}

export async function moveRate(db: Db, actor: ArtistActor, form: FormData, direction: "up" | "down") {
  const id = itemId(form);
  await changeRates(db, actor, (rates) => {
    const items = rateItems(rates);
    requireItem(items, id);
    return { ...rates, items: moveItem(items, id, direction) };
  });
}

const sharingSchema = z.object({ note: optionalText(300), visibleToVenues: checkbox });

/** The note for every rate and whether bars may see the list. */
export async function updateRateSharing(db: Db, actor: ArtistActor, form: FormData) {
  const input = parseForm(sharingSchema, form);
  await db.transaction(async (tx) => {
    const [row] = await tx.select({ rates: artist.rates }).from(artist).where(eq(artist.id, actor.artistId)).for("update");
    if (!row) throw new NotFoundError("artist");
    const rates: ArtistRates = { ...row.rates };
    if (input.note) rates.note = input.note;
    else delete rates.note;
    await tx.update(artist).set({ rates, visibleToVenues: input.visibleToVenues }).where(eq(artist.id, actor.artistId));
  });
}
