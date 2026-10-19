"use server";

import { runArtistAction } from "./run";
import { FormError } from "../services/forms";
import { updateProfile } from "../services/profile";
import { addRate, deleteRate, moveRate, updateRate, updateRateSharing } from "../services/rates";
import { archiveSong, createSong, moveSong, restoreSong, updateSong } from "../services/songs";
import { createPayoutMethod, deletePayoutMethod, setPayoutMethodEnabled, updatePayoutMethod } from "../services/payout-methods";
import { cancelShow, createShow, createSlot, deleteSlot, updateShow } from "../services/schedule";
import { answerBooking, answerEvent, setReviewHidden, type InboxAnswer } from "../services/inbox";
import { confirmSettlement, disputeSettlement } from "../services/settlements";

// Authenticated writes for the artist dashboard (docs/04). Each one checks the session and the
// ownership of every id it receives before touching a row. Form actions return the refusal as data
// for ActionForm; button actions (no fields to keep) return nothing.

const id = (form: FormData) => String(form.get("id") ?? "");

export async function saveProfile(form: FormData) {
  return runArtistAction(form, "/dashboard/profile", (db, actor) => updateProfile(db, actor, form));
}

export async function addRateAction(form: FormData) {
  return runArtistAction(form, "/dashboard/rates", (db, actor) => addRate(db, actor, form));
}

export async function saveRate(form: FormData) {
  return runArtistAction(form, "/dashboard/rates", (db, actor) => updateRate(db, actor, form));
}

export async function saveRateSharing(form: FormData) {
  return runArtistAction(form, "/dashboard/rates", (db, actor) => updateRateSharing(db, actor, form));
}

export async function addSong(form: FormData) {
  return runArtistAction(form, "/dashboard/repertoire", async (db, actor) => {
    const songId = await createSong(db, actor, form);
    return `/dashboard/repertoire/${songId}?status=saved`;
  });
}

export async function saveSong(form: FormData) {
  return runArtistAction(form, `/dashboard/repertoire/${encodeURIComponent(id(form))}`, (db, actor) => updateSong(db, actor, id(form), form));
}

export async function addPayoutMethod(form: FormData) {
  return runArtistAction(form, "/dashboard/payouts", (db, actor) => createPayoutMethod(db, actor, form));
}

export async function savePayoutMethod(form: FormData) {
  return runArtistAction(form, "/dashboard/payouts", (db, actor) => updatePayoutMethod(db, actor, id(form), form));
}

export async function addShow(form: FormData) {
  return runArtistAction(form, "/dashboard/schedule", (db, actor) => createShow(db, actor, form, new Date()));
}

export async function saveShow(form: FormData) {
  return runArtistAction(form, "/dashboard/schedule", (db, actor) => updateShow(db, actor, id(form), form, new Date()));
}

export async function addSlot(form: FormData) {
  return runArtistAction(form, "/dashboard/availability", (db, actor) => createSlot(db, actor, form, new Date()));
}

export async function archiveSongAction(form: FormData): Promise<void> {
  await runArtistAction(form, "/dashboard/repertoire", (db, actor) => archiveSong(db, actor, id(form)));
}

export async function restoreSongAction(form: FormData): Promise<void> {
  await runArtistAction(form, "/dashboard/repertoire", (db, actor) => restoreSong(db, actor, id(form)));
}

export async function moveSongAction(form: FormData): Promise<void> {
  const direction = form.get("direction") === "up" ? "up" : "down";
  await runArtistAction(form, "/dashboard/repertoire", (db, actor) => moveSong(db, actor, id(form), direction));
}

export async function moveRateAction(form: FormData): Promise<void> {
  const direction = form.get("direction") === "up" ? "up" : "down";
  await runArtistAction(form, "/dashboard/rates", (db, actor) => moveRate(db, actor, form, direction));
}

export async function removeRate(form: FormData): Promise<void> {
  await runArtistAction(form, "/dashboard/rates", (db, actor) => deleteRate(db, actor, form));
}

export async function togglePayoutMethod(form: FormData): Promise<void> {
  const enabled = form.get("enabled") === "true";
  await runArtistAction(form, "/dashboard/payouts", (db, actor) => setPayoutMethodEnabled(db, actor, id(form), enabled));
}

export async function removePayoutMethod(form: FormData): Promise<void> {
  await runArtistAction(form, "/dashboard/payouts", (db, actor) => deletePayoutMethod(db, actor, id(form)));
}

export async function cancelShowAction(form: FormData): Promise<void> {
  await runArtistAction(form, "/dashboard/schedule", (db, actor) => cancelShow(db, actor, id(form)));
}

export async function removeSlot(form: FormData): Promise<void> {
  await runArtistAction(form, "/dashboard/availability", (db, actor) => deleteSlot(db, actor, id(form)));
}

/** An unknown answer is refused, never read as "declined": that would be a final answer to a stranger. */
const answer = (form: FormData): InboxAnswer => {
  const to = String(form.get("to") ?? "");
  if (to === "accepted" || to === "declined" || to === "cancelled") return to;
  throw new FormError("status");
};

export async function answerBookingAction(form: FormData): Promise<void> {
  await runArtistAction(form, "/dashboard/inbox", async (db, actor) => answerBooking(db, actor, id(form), answer(form), new Date()));
}

export async function answerEventAction(form: FormData): Promise<void> {
  await runArtistAction(form, "/dashboard/inbox", async (db, actor) => answerEvent(db, actor, id(form), answer(form)));
}

export async function hideReviewAction(form: FormData): Promise<void> {
  await runArtistAction(form, "/dashboard/inbox", (db, actor) => setReviewHidden(db, actor, id(form), form.get("hidden") === "1"));
}

export async function confirmSettlementAction(form: FormData): Promise<void> {
  await runArtistAction(form, "/dashboard/settlements", (db, actor) => confirmSettlement(db, actor, id(form)));
}

export async function disputeSettlementAction(form: FormData) {
  return runArtistAction(form, "/dashboard/settlements", (db, actor) => disputeSettlement(db, actor, id(form), form));
}
