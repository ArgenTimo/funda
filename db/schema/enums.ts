import { pgEnum } from "drizzle-orm/pg-core";

import { inboxRequestStatuses } from "@/lib/domain/inbox-request";
import { performanceStatuses } from "@/lib/domain/performance";
import { queueStates } from "@/lib/domain/queue";
import { settlementStatuses } from "@/lib/domain/settlement-status";
import { songRequestStatuses } from "@/lib/domain/song-request";
import { tipStatuses } from "@/lib/domain/tip";
import { themes } from "@/lib/theme/theme";

// Status enums come from the machines in lib/domain, so the database and the code share one list.
export const songRequestStatus = pgEnum("song_request_status", songRequestStatuses);
export const tipStatus = pgEnum("tip_status", tipStatuses);
export const settlementStatus = pgEnum("settlement_status", settlementStatuses);
export const performanceStatus = pgEnum("performance_status", performanceStatuses);
export const inboxRequestStatus = pgEnum("inbox_request_status", inboxRequestStatuses);

export const accountRole = pgEnum("account_role", ["artist", "venue_admin", "admin"]);
export const theme = pgEnum("theme", themes);
export const artistKind = pgEnum("artist_kind", ["bar", "street", "both"]);
export const ownerKind = pgEnum("owner_kind", ["artist", "venue"]);
export const payoutMethodType = pgEnum("payout_method_type", ["mp_link", "alias_cvu", "paypal", "other"]);
export const venueNoteStatus = pgEnum("venue_note_status", ["none", "card_given", "requested", "played"]);
export const performanceSource = pgEnum("performance_source", ["booking", "manual", "street_checkin"]);
export const payoutMode = pgEnum("payout_mode", ["artist_direct", "via_venue"]);
export const queueOrigin = pgEnum("queue_origin", ["setlist", "vote", "request"]);
export const queueState = pgEnum("queue_state", queueStates);
export const tipReceiverKind = pgEnum("tip_receiver_kind", ["artist", "venue_for_artist", "venue"]);
export const reviewAuthorKind = pgEnum("review_author_kind", ["listener", "venue"]);
export const eventType = pgEnum("event_type", ["corporate", "birthday", "wedding", "other"]);
export const learnRequestStatus = pgEnum("learn_request_status", ["new", "learning", "learned", "declined"]);
export const shortLinkTarget = pgEnum("short_link_target", [
  "artist_live",
  "artist_profile",
  "artist_venues",
  "artist_event",
  "venue_tip",
]);
