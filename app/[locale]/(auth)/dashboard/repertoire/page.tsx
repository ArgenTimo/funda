import { ArrowDown, ArrowUp } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { FormStatus } from "@/components/dashboard/form-status";
import { LocaleInput } from "@/components/dashboard/locale-input";
import { SongFields } from "@/components/dashboard/song-fields";
import { Button } from "@/components/ui/button";
import { Link } from "@/lib/i18n/navigation";
import { addSong, archiveSongAction, moveSongAction, restoreSongAction } from "@/server/actions/dashboard";
import { requireArtist } from "@/server/auth";
import { getDb } from "@/server/db";
import { listSongs } from "@/server/services/songs";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; error?: string }> };

export default async function RepertoirePage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const songs = await listSongs(getDb(), await requireArtist(locale));
  const t = await getTranslations("dashboard.repertoire");
  const active = songs.filter((s) => !s.archivedAt);
  const archived = songs.filter((s) => s.archivedAt);

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold">{t("title", { count: active.length })}</h1>
      <FormStatus {...await searchParams} />
      <ol className="divide-y rounded-lg border">
        {active.map((song, i) => (
          <li key={song.id} className="flex items-center gap-2 p-2">
            <Link href={`/dashboard/repertoire/${song.id}`} className="min-h-11 flex-1 rounded-md px-2 py-1.5">
              <span className="block text-base font-medium">{song.title}</span>
              {song.originalArtist ? <span className="text-muted-foreground block text-sm">{song.originalArtist}</span> : null}
            </Link>
            <form action={moveSongAction}>
              <LocaleInput locale={locale} />
              <input type="hidden" name="id" value={song.id} />
              <input type="hidden" name="direction" value="up" />
              <Button type="submit" variant="ghost" size="icon" disabled={i === 0} aria-label={t("moveUp", { title: song.title })}>
                <ArrowUp aria-hidden />
              </Button>
            </form>
            <form action={moveSongAction}>
              <LocaleInput locale={locale} />
              <input type="hidden" name="id" value={song.id} />
              <input type="hidden" name="direction" value="down" />
              <Button type="submit" variant="ghost" size="icon" disabled={i === active.length - 1} aria-label={t("moveDown", { title: song.title })}>
                <ArrowDown aria-hidden />
              </Button>
            </form>
            <form action={archiveSongAction}>
              <LocaleInput locale={locale} />
              <input type="hidden" name="id" value={song.id} />
              <Button type="submit" variant="ghost">
                {t("archive")}
              </Button>
            </form>
          </li>
        ))}
      </ol>

      <details className="rounded-lg border p-4">
        <summary className="min-h-11 cursor-pointer text-lg font-medium">{t("add")}</summary>
        <form action={addSong} className="mt-4 space-y-5">
          <LocaleInput locale={locale} />
          <SongFields withLyrics />
          <Button type="submit" className="w-full sm:w-auto">
            {t("addSubmit")}
          </Button>
        </form>
      </details>

      {archived.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-lg font-medium">{t("archived")}</h2>
          <ul className="divide-y rounded-lg border">
            {archived.map((song) => (
              <li key={song.id} className="flex items-center justify-between gap-2 p-2">
                <span className="text-muted-foreground px-2 text-base">{song.title}</span>
                <form action={restoreSongAction}>
                  <LocaleInput locale={locale} />
                  <input type="hidden" name="id" value={song.id} />
                  <Button type="submit" variant="ghost">
                    {t("restore")}
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </section>
  );
}
