"use client";

import { ArrowDown, ArrowUp, ChevronsUp, Minus, Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { formatMoney, isCurrency } from "@/lib/domain/currency";
import { formatDuration } from "@/lib/time";
import {
  acceptRequestAction,
  addToQueueAction,
  confirmRequestPaymentAction,
  confirmTipAction,
  declineRequestAction,
  endShowAction,
  hideReviewAction,
  moveQueueItemAction,
  nextSongAction,
  refreshStage,
  rejectTipAction,
  removeQueueItemAction,
  setPayoutModeAction,
  skipSongAction,
  type StageResult,
} from "@/server/actions/stage";
import type { StageState } from "@/server/services/stage";
import { Lyrics } from "./lyrics";

const POLL_MS = 5000;
const SEP = " · ";
type Tab = "song" | "queue" | "feed";

function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

/** Keep the phone's screen on while the stage is open; browsers without the API just skip it. */
function useWakeLock() {
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const request = async () => {
      try {
        const nav = navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> } };
        if (document.visibilityState === "visible" && nav.wakeLock) lock = await nav.wakeLock.request("screen");
      } catch {
        lock = null;
      }
    };
    void request();
    document.addEventListener("visibilitychange", request);
    return () => {
      document.removeEventListener("visibilitychange", request);
      void lock?.release().catch(() => {});
    };
  }, []);
}

function money(amount: number, currency: string, locale: string) {
  return isCurrency(currency) ? formatMoney(amount, currency, locale) : `${amount} ${currency}`;
}

export function StageScreen({ initial, locale, venues }: { initial: StageState; locale: string; venues: Array<{ id: string; name: string }> }) {
  const t = useTranslations("stage");
  const router = useRouter();
  const [state, setState] = useState<StageState>(initial);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("song");
  const [fontSize, setFontSize] = useState(20);
  const [autoScroll, setAutoScroll] = useState(false);
  const [endArmed, setEndArmed] = useState(false);
  const [payoutOpen, setPayoutOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const busy = useRef(false);
  const now = useNow(1000);
  useWakeLock();

  const show = state.show;
  const apply = (result: StageResult) => {
    setError(result.error ?? null);
    if (result.state) setState(result.state);
    else router.refresh();
  };
  const act = (work: () => Promise<StageResult>) => {
    busy.current = true;
    startTransition(async () => {
      try {
        apply(await work());
      } catch {
        setError(t("offline"));
      } finally {
        busy.current = false;
      }
    });
  };

  // New requests, claims and reviews arrive by polling (docs/08); a tap in progress wins.
  useEffect(() => {
    const id = setInterval(async () => {
      if (busy.current || document.visibilityState !== "visible") return;
      try {
        const result = await refreshStage(locale);
        if (!busy.current) apply(result);
      } catch {
        // Bar Wi-Fi drops; the next poll tries again.
      }
    }, POLL_MS);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);

  const current = state.current;
  const [nextUp] = state.queue;
  const elapsed = current?.startedAt ? Math.max(0, Math.floor((now - Date.parse(current.startedAt)) / 1000)) : 0;
  const duration = current?.durationSec ?? null;
  const waiting = state.feed.requests.filter((r) => r.status === "pending" || r.status === "paid_claimed").length + state.feed.tips.length;

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: "song", label: t("tabs.song") },
    { id: "queue", label: t("tabs.queue", { count: state.queue.length }) },
    { id: "feed", label: waiting > 0 ? t("tabs.feedWaiting", { count: waiting }) : t("tabs.feed") },
  ];

  return (
    <div className="bg-background flex h-dvh flex-col" aria-busy={pending}>
      <header className="flex items-center gap-2 border-b px-3 py-1.5">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{show.venueName ?? t("street")}</p>
          <button type="button" className="text-muted-foreground min-h-8 text-sm underline" onClick={() => setPayoutOpen((v) => !v)} aria-expanded={payoutOpen}>
            {t(`payout.${show.payoutMode}`)}
          </button>
        </div>
        <Button
          type="button"
          variant={endArmed ? "destructive" : "outline"}
          onClick={() => (endArmed ? act(() => endShowAction(locale, show.id)) : setEndArmed(true))}
          onBlur={() => setEndArmed(false)}
        >
          {endArmed ? t("endConfirm") : t("end")}
        </Button>
      </header>

      {payoutOpen ? (
        <form
          className="space-y-2 border-b px-3 py-3"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            act(() => setPayoutModeAction(locale, show.id, String(data.get("payoutMode")), String(data.get("payoutVenueId") ?? "")));
            setPayoutOpen(false);
          }}
        >
          <label className="block text-sm font-medium" htmlFor="stage-payoutMode">
            {t("payout.label")}
          </label>
          <select id="stage-payoutMode" name="payoutMode" defaultValue={show.payoutMode} className="border-input bg-background h-11 w-full rounded-md border px-3 text-base">
            <option value="artist_direct">{t("payout.artist_direct")}</option>
            <option value="via_venue">{t("payout.via_venue")}</option>
          </select>
          <label className="block text-sm font-medium" htmlFor="stage-payoutVenueId">
            {t("payout.venue")}
          </label>
          <select id="stage-payoutVenueId" name="payoutVenueId" defaultValue={show.payoutVenueId ?? ""} className="border-input bg-background h-11 w-full rounded-md border px-3 text-base">
            <option value="">{t("payout.noVenue")}</option>
            {venues.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
          <Button type="submit" className="w-full">
            {t("payout.save")}
          </Button>
        </form>
      ) : null}

      <nav className="grid grid-cols-3 border-b" aria-label={t("tabs.label")}>
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={tab === item.id}
            onClick={() => setTab(item.id)}
            className={`min-h-11 px-1 text-sm font-medium ${tab === item.id ? "border-primary border-b-2" : "text-muted-foreground"}`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {error ? (
        <p role="alert" className="border-destructive text-destructive mx-3 mt-2 rounded-md border px-3 py-2 text-base">
          {error}
        </p>
      ) : null}

      <main className="flex min-h-0 flex-1 flex-col">
        {tab === "song" ? (
          current ? (
            <>
              <div className="flex items-start gap-2 px-4 pt-3 pb-2">
                <div className="min-w-0 flex-1">
                  <h1 className="text-2xl leading-tight font-semibold">{current.title}</h1>
                  <p className="text-muted-foreground text-base">
                    {[current.key ? t("key", { key: current.key }) : null, duration ? `${formatDuration(elapsed)} / ${formatDuration(duration)}` : formatDuration(elapsed)]
                      .filter(Boolean)
                      .join(SEP)}
                  </p>
                </div>
                <Button type="button" variant="ghost" size="icon" aria-label={t("smaller")} onClick={() => setFontSize((s) => Math.max(14, s - 2))}>
                  <Minus aria-hidden />
                </Button>
                <Button type="button" variant="ghost" size="icon" aria-label={t("bigger")} onClick={() => setFontSize((s) => Math.min(40, s + 2))}>
                  <Plus aria-hidden />
                </Button>
              </div>
              <label className="flex min-h-11 items-center gap-3 px-4 text-base">
                <input type="checkbox" className="size-5" checked={autoScroll} onChange={(e) => setAutoScroll(e.target.checked)} />
                {t("autoScroll")}
              </label>
              {current.lyricsChords ? (
                <Lyrics
                  key={current.itemId}
                  text={current.lyricsChords}
                  fontSize={fontSize}
                  autoScroll={autoScroll}
                  remainingSec={(duration ?? 240) - elapsed}
                  onTouch={() => setAutoScroll(false)}
                />
              ) : (
                <p className="text-muted-foreground px-4 text-base">{t("noLyrics")}</p>
              )}
            </>
          ) : (
            <div className="space-y-2 px-4 py-6">
              <h1 className="text-2xl font-semibold">{state.queue.length > 0 ? t("ready") : t("queueEmpty")}</h1>
              <p className="text-muted-foreground text-base">{state.queue.length > 0 ? t("readyHint") : t("queueEmptyHint")}</p>
            </div>
          )
        ) : null}

        {tab === "queue" ? (
          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
            {state.queue.length === 0 ? <p className="text-muted-foreground px-1 text-base">{t("queueEmpty")}</p> : null}
            <ol className="divide-y rounded-lg border">
              {state.queue.map((item, i) => (
                <li key={item.itemId} className="flex items-center gap-1 py-1 ps-3">
                  <div className="min-w-0 flex-1 py-1">
                    <span className="block truncate text-base font-medium">{item.title}</span>
                    <span className="text-muted-foreground block text-sm">
                      {[item.origin === "request" ? t("origin.request") : null, item.votes > 0 ? t("votes", { count: item.votes }) : null, item.durationSec ? formatDuration(item.durationSec) : null]
                        .filter(Boolean)
                        .join(SEP)}
                    </span>
                  </div>
                  <Button type="button" variant="ghost" size="icon" disabled={i === 0} aria-label={t("playNext", { title: item.title })} onClick={() => act(() => moveQueueItemAction(locale, show.id, item.itemId, "next"))}>
                    <ChevronsUp aria-hidden />
                  </Button>
                  <Button type="button" variant="ghost" size="icon" disabled={i === 0} aria-label={t("moveUp", { title: item.title })} onClick={() => act(() => moveQueueItemAction(locale, show.id, item.itemId, "up"))}>
                    <ArrowUp aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={i === state.queue.length - 1}
                    aria-label={t("moveDown", { title: item.title })}
                    onClick={() => act(() => moveQueueItemAction(locale, show.id, item.itemId, "down"))}
                  >
                    <ArrowDown aria-hidden />
                  </Button>
                  <Button type="button" variant="ghost" size="icon" aria-label={t("remove", { title: item.title })} onClick={() => act(() => removeQueueItemAction(locale, show.id, item.itemId))}>
                    <X aria-hidden />
                  </Button>
                </li>
              ))}
            </ol>
            {state.others.length > 0 ? (
              <details className="mt-4 rounded-lg border p-3">
                <summary className="min-h-11 cursor-pointer py-2.5 text-base font-medium">{t("addBack", { count: state.others.length })}</summary>
                <ul className="divide-y">
                  {state.others.map((s) => (
                    <li key={s.songId} className="flex items-center gap-2 py-1">
                      <span className="min-w-0 flex-1 truncate text-base">{[s.title, s.votes > 0 ? t("votes", { count: s.votes }) : null].filter(Boolean).join(SEP)}</span>
                      <Button type="button" variant="outline" aria-label={t("addLabel", { title: s.title })} onClick={() => act(() => addToQueueAction(locale, show.id, s.songId))}>
                        {t("add")}
                      </Button>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
        ) : null}

        {tab === "feed" ? (
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-3">
            {state.feed.requests.length + state.feed.tips.length + state.feed.reviews.length === 0 ? <p className="text-muted-foreground px-1 text-base">{t("feed.empty")}</p> : null}
            {state.feed.requests.map((r) => (
              <article key={r.id} className="space-y-2 rounded-lg border p-3">
                <p className="text-base font-medium">{t("feed.request", { title: r.title })}</p>
                <p className="text-muted-foreground text-sm">
                  {[r.amount > 0 ? money(r.amount, r.currency, locale) : t("feed.free"), t(`feed.requestStatus.${r.status}`)].join(SEP)}
                </p>
                {r.comment ? <p className="text-base">{r.comment}</p> : null}
                {r.contact ? <p className="text-muted-foreground text-sm break-all">{r.contact}</p> : null}
                {r.status === "pending" ? (
                  <div className="flex gap-2">
                    <Button type="button" className="flex-1" onClick={() => act(() => acceptRequestAction(locale, show.id, r.id))}>
                      {t("feed.accept")}
                    </Button>
                    <Button type="button" variant="outline" className="flex-1" onClick={() => act(() => declineRequestAction(locale, r.id))}>
                      {t("feed.decline")}
                    </Button>
                  </div>
                ) : null}
                {r.status === "paid_claimed" ? (
                  <Button type="button" className="w-full" onClick={() => act(() => confirmRequestPaymentAction(locale, r.id))}>
                    {t("feed.confirmPayment")}
                  </Button>
                ) : null}
              </article>
            ))}
            {state.feed.tips.map((tip) => (
              <article key={tip.id} className="space-y-2 rounded-lg border p-3">
                <p className="text-base font-medium">{tip.amount > 0 ? t("feed.tip", { amount: money(tip.amount, tip.currency, locale) }) : t("feed.message")}</p>
                {tip.comment ? <p className="text-base">{tip.comment}</p> : null}
                {tip.contact ? <p className="text-muted-foreground text-sm break-all">{tip.contact}</p> : null}
                <div className="flex gap-2">
                  <Button type="button" className="flex-1" onClick={() => act(() => confirmTipAction(locale, tip.id))}>
                    {tip.amount > 0 ? t("feed.confirmTip") : t("feed.seen")}
                  </Button>
                  {tip.amount > 0 ? (
                    <Button type="button" variant="outline" className="flex-1" onClick={() => act(() => rejectTipAction(locale, tip.id))}>
                      {t("feed.rejectTip")}
                    </Button>
                  ) : null}
                </div>
              </article>
            ))}
            {state.feed.reviews.map((review) => (
              <article key={review.id} className="space-y-2 rounded-lg border p-3">
                <p className="text-base font-medium" aria-label={t("feed.rating", { rating: review.rating })}>
                  {"★".repeat(review.rating)}
                  <span className="text-muted-foreground">{"★".repeat(5 - review.rating)}</span>
                </p>
                {review.text ? <p className="text-base">{review.text}</p> : null}
                <Button type="button" variant="ghost" onClick={() => act(() => hideReviewAction(locale, review.id))}>
                  {t("feed.hide")}
                </Button>
              </article>
            ))}
          </div>
        ) : null}
      </main>

      <footer className="flex gap-2 border-t px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {current ? (
          <Button type="button" variant="outline" size="lg" className="h-16" disabled={pending} onClick={() => act(() => skipSongAction(locale, show.id))}>
            {t("skip")}
          </Button>
        ) : null}
        <Button
          type="button"
          size="lg"
          className="h-16 min-w-0 flex-1 text-lg"
          disabled={pending || (!current && !nextUp)}
          onClick={() => act(() => nextSongAction(locale, show.id))}
        >
          <span className="truncate">{current ? (nextUp ? t("nextWith", { title: nextUp.title }) : t("finishSong")) : t("startFirst")}</span>
        </Button>
      </footer>
    </div>
  );
}
