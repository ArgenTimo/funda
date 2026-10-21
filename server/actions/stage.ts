"use server";

import { redirect } from "next/navigation";

import type { Db } from "@/db/client";
import { enabledLocales, defaultLocale } from "@/lib/i18n/locales";
import { hasModule } from "@/lib/modules";
import { IllegalTransitionError } from "@/lib/domain/status-machine";
import { requireArtist } from "../auth";
import { getDb } from "../db";
import { broadcastLiveState } from "../realtime/broadcast";
import { NotFoundError, type ArtistActor } from "../services/actor";
import { FormError } from "../services/forms";
import * as stage from "../services/stage";
import { errorMessage } from "./run";

// Stage mode writes (docs/04). The stage screen calls these directly and gets the fresh state back,
// so a tap between songs costs one round trip. Every change that a listener can see is broadcast
// on the show's public channel afterwards.

export type StageResult = { state: stage.StageState | null; error?: string };

const localeOf = (value: string) => enabledLocales.find((l) => l === value) ?? defaultLocale;

async function run(locale: string, work: (db: Db, actor: ArtistActor) => Promise<string | null | void>): Promise<StageResult> {
  const lang = localeOf(locale);
  const actor = await requireArtist(lang);
  const db = getDb();
  if (!hasModule(actor, "live")) return { state: null, error: await errorMessage(lang, "liveOff") };
  let error: string | undefined;
  try {
    const publish = await work(db, actor);
    if (publish) await broadcastLiveState(db, publish);
  } catch (caught) {
    const key =
      caught instanceof FormError
        ? (caught.reason ?? caught.field)
        : caught instanceof NotFoundError
          ? "not_found"
          : caught instanceof IllegalTransitionError
            ? "status"
            : null;
    if (key === null) throw caught;
    error = await errorMessage(lang, key);
  }
  return { state: await stage.getStage(db, actor), error };
}

/** Polled by the stage screen every few seconds: new requests, claims and reviews (docs/08). */
export async function refreshStage(locale: string): Promise<StageResult> {
  return run(locale, async () => null);
}

/** A form post: start now or a scheduled show, then open the stage. */
export async function startShowAction(form: FormData): Promise<{ error: string; field: string } | void> {
  const lang = localeOf(String(form.get("locale") ?? ""));
  const actor = await requireArtist(lang);
  const db = getDb();
  if (!hasModule(actor, "live")) redirect(`/${lang}/stage`);
  try {
    const id = await stage.startShow(db, actor, form, new Date());
    await broadcastLiveState(db, id);
  } catch (caught) {
    if (!(caught instanceof FormError || caught instanceof NotFoundError || caught instanceof IllegalTransitionError)) throw caught;
    const field = caught instanceof FormError ? caught.field : "status";
    const key = caught instanceof FormError ? (caught.reason ?? caught.field) : caught instanceof NotFoundError ? "not_found" : "status";
    if (form.get("_js") === "1") return { error: await errorMessage(lang, key), field };
    redirect(`/${lang}/stage?error=${encodeURIComponent(key)}`);
  }
  redirect(`/${lang}/stage`);
}

export async function nextSongAction(locale: string, performanceId: string) {
  return run(locale, async (db, actor) => {
    await stage.advance(db, actor, performanceId, "next", new Date());
    return performanceId;
  });
}

export async function skipSongAction(locale: string, performanceId: string) {
  return run(locale, async (db, actor) => {
    await stage.advance(db, actor, performanceId, "skip", new Date());
    return performanceId;
  });
}

export async function moveQueueItemAction(locale: string, itemId: string, direction: "up" | "down" | "next") {
  return run(locale, async (db, actor) => {
    // The show the service found the row in, not the id the client sent.
    return stage.moveQueueItem(db, actor, itemId, direction === "up" || direction === "down" ? direction : "next");
  });
}

export async function removeQueueItemAction(locale: string, itemId: string) {
  return run(locale, async (db, actor) => {
    // The show the service found the row in, not the id the client sent.
    return stage.removeQueueItem(db, actor, itemId);
  });
}

export async function addToQueueAction(locale: string, performanceId: string, songId: string) {
  return run(locale, async (db, actor) => {
    await stage.addToQueue(db, actor, performanceId, songId);
    return performanceId;
  });
}

export async function acceptRequestAction(locale: string, requestId: string) {
  return run(locale, async (db, actor) => {
    // The show the service found the row in, not the id the client sent.
    return stage.acceptRequest(db, actor, requestId);
  });
}

export async function declineRequestAction(locale: string, requestId: string) {
  return run(locale, (db, actor) => stage.declineRequest(db, actor, requestId));
}

export async function confirmRequestPaymentAction(locale: string, requestId: string) {
  return run(locale, (db, actor) => stage.confirmRequestPayment(db, actor, requestId));
}

export async function confirmTipAction(locale: string, tipId: string) {
  return run(locale, (db, actor) => stage.confirmTip(db, actor, tipId));
}

export async function rejectTipAction(locale: string, tipId: string) {
  return run(locale, (db, actor) => stage.rejectTip(db, actor, tipId));
}

export async function hideReviewAction(locale: string, reviewId: string) {
  return run(locale, (db, actor) => stage.hideReview(db, actor, reviewId));
}

export async function setPayoutModeAction(locale: string, performanceId: string, payoutMode: string) {
  const form = new FormData();
  form.set("payoutMode", payoutMode);
  return run(locale, async (db, actor) => {
    await stage.setPayoutMode(db, actor, performanceId, form);
    return performanceId;
  });
}

export async function endShowAction(locale: string, performanceId: string) {
  return run(locale, async (db, actor) => {
    await stage.endShow(db, actor, performanceId, new Date());
    return performanceId;
  });
}
