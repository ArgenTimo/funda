"use server";

import { runVenueAction } from "./run";
import { FormError } from "../services/forms";
import { createPayoutMethod, deletePayoutMethod, setPayoutMethodEnabled, updatePayoutMethod } from "../services/payout-methods";
import { answerVenueTip, confirmVenueRequest, markSettlementPaidOut } from "../services/settlements";
import { answerStaffTip, setStaffTipPage } from "../services/venue-tips";

// Authenticated writes for the venue dashboard (docs/04 "Venue admin"). Each one finds the venue the
// signed-in account runs and checks every id belongs to it.

const id = (form: FormData) => String(form.get("id") ?? "");

export async function confirmVenueClaim(form: FormData): Promise<void> {
  const kind = form.get("kind");
  await runVenueAction(form, "/venue", async (db, actor) => {
    if (kind === "tip") return answerVenueTip(db, actor, id(form), form.get("to") === "rejected" ? "rejected" : "confirmed");
    if (kind === "request") return confirmVenueRequest(db, actor, id(form));
    throw new FormError("status");
  });
}

export async function markPaidOutAction(form: FormData): Promise<void> {
  await runVenueAction(form, "/venue", (db, actor) => markSettlementPaidOut(db, actor, id(form)));
}

export async function addVenuePayoutMethod(form: FormData) {
  return runVenueAction(form, "/venue/payouts", (db, actor) => createPayoutMethod(db, actor, form));
}

export async function saveVenuePayoutMethod(form: FormData) {
  return runVenueAction(form, "/venue/payouts", (db, actor) => updatePayoutMethod(db, actor, id(form), form));
}

export async function toggleVenuePayoutMethod(form: FormData): Promise<void> {
  const enabled = form.get("enabled") === "true";
  await runVenueAction(form, "/venue/payouts", (db, actor) => setPayoutMethodEnabled(db, actor, id(form), enabled));
}

export async function removeVenuePayoutMethod(form: FormData): Promise<void> {
  await runVenueAction(form, "/venue/payouts", (db, actor) => deletePayoutMethod(db, actor, id(form)));
}

export async function answerStaffTipAction(form: FormData): Promise<void> {
  await runVenueAction(form, "/venue/tips", (db, actor) => answerStaffTip(db, actor, id(form), form.get("to") === "rejected" ? "rejected" : "confirmed"));
}

export async function setStaffTipPageAction(form: FormData): Promise<void> {
  const on = form.get("on") === "true";
  await runVenueAction(form, "/venue/tips", (db, actor) => setStaffTipPage(db, actor, on));
}
