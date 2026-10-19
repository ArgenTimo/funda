"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { listen } from "@/lib/realtime/listen";
import type { PublicLiveState } from "@/server/services/live-state";
import { turnstileToken, warmTurnstile } from "./turnstile";

const POLL_MS = 15_000;
const VOTED_KEY = "funda.voted";

type Song = { id: string; title: string; originalArtist: string | null };

function readVoted(showId: string): string[] {
  try {
    const all = JSON.parse(window.localStorage.getItem(VOTED_KEY) ?? "{}") as Record<string, string[]>;
    return all[showId] ?? [];
  } catch {
    return [];
  }
}

function saveVoted(showId: string, songs: string[]) {
  try {
    window.localStorage.setItem(VOTED_KEY, JSON.stringify({ [showId]: songs }));
  } catch {
    // Private mode: the server still refuses a second vote.
  }
}

/**
 * Now playing, what comes next and "I want this" (docs/01). Updates arrive on the show's Broadcast
 * channel; while the socket is down (bar Wi-Fi) the page polls every 15 s.
 */
export function LiveShow({
  initial,
  songs,
  realtime,
  siteKey,
  children,
  request,
  after,
}: {
  initial: PublicLiveState;
  songs: Song[];
  realtime: { url: string; anonKey: string };
  siteKey: string;
  /** The virtual case: between now playing and the votes, so it is on the first screen. */
  children?: React.ReactNode;
  /** The request form or a request's status: right under the case, so it is seen on return. */
  request?: React.ReactNode;
  /** The review form: once the first song has started, and after the show. */
  after?: React.ReactNode;
}) {
  const t = useTranslations("live");
  const [state, setState] = useState(initial);
  const [voted, setVoted] = useState<string[]>([]);
  const [pendingVote, setPendingVote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [started, setStarted] = useState(Boolean(initial.current));
  const showId = initial.performanceId;

  // eslint-disable-next-line react-hooks/set-state-in-effect -- this device's votes live in its own storage, read after mount
  useEffect(() => setVoted(readVoted(showId)), [showId]);

  useEffect(() => {
    let joined = false;
    // One read in flight at a time, at most one a second; a signal during a read asks for one more
    // afterwards. A burst of messages (votes, or anyone sending on the public channel) is one read.
    let inFlight = false;
    let again = false;
    let last = 0;
    const poll = async (): Promise<void> => {
      if (inFlight) {
        again = true;
        return;
      }
      inFlight = true;
      const wait = last + 1000 - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      try {
        last = Date.now();
        const response = await fetch(`/api/p/${showId}/state`, { cache: "no-store" });
        if (response.ok) setState((await response.json()) as PublicLiveState);
      } catch {
        // Offline for a moment; the next poll tries again.
      } finally {
        inFlight = false;
        if (again) {
          again = false;
          void poll();
        }
      }
    };
    const sub = listen({
      ...realtime,
      channel: `performance:${showId}`,
      event: "state",
      // Anyone holding the public key can send on a public channel, so a message only says "something
      // changed"; the state itself always comes from the server (docs/08).
      onMessage: () => void poll(),
      onStatus: (ok) => {
        // A socket that just came back may have missed a change.
        if (ok && !joined) void poll();
        joined = ok;
      },
    });
    const timer = setInterval(() => {
      if (!joined && document.visibilityState === "visible") void poll();
    }, POLL_MS);
    return () => {
      sub.close();
      clearInterval(timer);
    };
  }, [showId, realtime]);

  async function voteFor(songId: string) {
    setPendingVote(songId);
    setError(null);
    try {
      const token = await turnstileToken(siteKey);
      const response = await fetch(`/api/p/${showId}/vote`, { method: "POST", body: JSON.stringify({ songId, turnstileToken: token }), headers: { "content-type": "application/json" } });
      const body = (await response.json()) as { votes?: Record<string, number>; error?: string };
      if (response.ok || body.error === "already_voted") {
        const next = [...new Set([...voted, songId])];
        setVoted(next);
        saveVoted(showId, next);
        if (body.votes) setState((s) => ({ ...s, votes: body.votes! }));
      } else {
        setError(t.has(`errors.${body.error}`) ? t(`errors.${body.error}`) : t("errors.generic"));
      }
    } catch {
      setError(t("errors.offline"));
    } finally {
      setPendingVote(null);
    }
  }

  const live = state.status === "live";
  // The review form waits for the first song; once it has played, it stays.
  if (state.current && !started) setStarted(true);
  // The repertoire's own order, so a list does not jump under the thumb; the song playing now is not
  // offered (docs/01: votes are advice for what comes later).
  const votable = songs.filter((song) => song.id !== state.current?.songId);

  // One tree for every state: the case below keeps its place (and a half-done tip) when the show ends.
  return (
    <>
      <section aria-live="polite" className="space-y-1">
        {live ? (
          <>
            {state.current ? (
              <>
                <p className="text-muted-foreground text-base font-medium">{t("nowPlaying")}</p>
                <h1 className="text-3xl leading-tight font-semibold">{state.current.title}</h1>
                {state.current.originalArtist ? <p className="text-muted-foreground text-lg">{state.current.originalArtist}</p> : null}
              </>
            ) : (
              <h1 className="text-2xl font-semibold">{t("showStarted")}</h1>
            )}
            {state.queue.length > 0 ? (
              <p className="text-muted-foreground pt-1 text-base">{t("upNext", { titles: state.queue.slice(0, 3).map((q) => q.title).join(" · ") })}</p>
            ) : null}
          </>
        ) : (
          <>
            <h1 className="text-2xl font-semibold">{t("ended")}</h1>
            <p className="text-muted-foreground text-base">{children ? t("endedHint") : t("endedThanks")}</p>
          </>
        )}
      </section>

      {children}

      {live ? request : null}

      {live && votable.length > 0 ? (
        <section className="space-y-3" onPointerDown={warmTurnstile}>
          <h2 className="text-xl font-semibold">{t("vote.title")}</h2>
          <p className="text-muted-foreground text-base">{t("vote.hint")}</p>
          {error ? (
            <p role="alert" className="border-destructive text-destructive rounded-md border px-3 py-2 text-base">
              {error}
            </p>
          ) : null}
          <ul className="divide-y rounded-lg border">
            {votable.map((song) => {
              const count = state.votes[song.id] ?? 0;
              const mine = voted.includes(song.id);
              return (
                <li key={song.id} className="flex items-center gap-3 py-1.5 ps-3 pe-1.5">
                  <div className="min-w-0 flex-1">
                    <span className="block text-base font-medium">{song.title}</span>
                    {count > 0 ? <span className="text-muted-foreground block text-base">{t("vote.count", { count })}</span> : null}
                  </div>
                  <button
                    type="button"
                    disabled={mine || pendingVote !== null}
                    onClick={() => voteFor(song.id)}
                    aria-label={mine ? t("vote.votedLabel", { title: song.title }) : t("vote.buttonLabel", { title: song.title })}
                    title={song.title}
                    className="border-input min-h-11 min-w-24 rounded-md border px-3 text-base font-medium disabled:opacity-60"
                  >
                    {mine ? t("vote.voted") : pendingVote === song.id ? t("vote.sending") : t("vote.button")}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      {started || !live ? after : null}
    </>
  );
}
