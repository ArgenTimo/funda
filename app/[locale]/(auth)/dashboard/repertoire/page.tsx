import { Archive, ArrowDown, ArrowUp } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { ActionForm } from "@/components/dashboard/action-form";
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

function SongButton({ action, locale, id, extra, label, children, disabled }: {
  action: (form: FormData) => Promise<void>;
  locale: string;
  id: string;
  extra?: Record<string, string>;
  label: string;
  children: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <form action={action}>
      <LocaleInput locale={locale} />
      <input type="hidden" name="id" value={id} />
      {Object.entries(extra ?? {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Button type="submit" variant="ghost" size="icon" disabled={disabled} aria-label={label} title={label}>
        {children}
      </Button>
    </form>
  );
}

export default async function RepertoirePage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const songs = await listSongs(getDb(), await requireArtist(locale));
  const t = await getTranslations("dashboard.repertoire");
  const query = await searchParams;
  const active = songs.filter((s) => !s.archivedAt);
  const archived = songs.filter((s) => s.archivedAt);

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold">{t("title", { count: active.length })}</h1>
      <FormStatus {...query} />

      {/* First, so adding a song does not mean scrolling past thirty. */}
      <details className="rounded-lg border p-4" open={Boolean(query.error) || active.length === 0}>
        <summary className="min-h-11 cursor-pointer text-lg font-medium">{t("add")}</summary>
        <ActionForm action={addSong} className="mt-4 space-y-5">
          <LocaleInput locale={locale} />
          <SongFields withLyrics locale={locale} />
          <Button type="submit" className="w-full sm:w-auto">
            {t("addSubmit")}
          </Button>
        </ActionForm>
      </details>

      <ol className="divide-y rounded-lg border">
        {active.map((song, i) => (
          <li key={song.id} className="flex items-center gap-1 py-1 ps-1">
            <Link href={`/dashboard/repertoire/${song.id}`} className="min-h-11 min-w-0 flex-1 rounded-md px-2 py-1.5">
              <span className="block text-base font-medium">{song.title}</span>
              {song.originalArtist ? <span className="text-muted-foreground block text-sm">{song.originalArtist}</span> : null}
            </Link>
            <SongButton action={moveSongAction} locale={locale} id={song.id} extra={{ direction: "up" }} label={t("moveUp", { title: song.title })} disabled={i === 0}>
              <ArrowUp aria-hidden />
            </SongButton>
            <SongButton action={moveSongAction} locale={locale} id={song.id} extra={{ direction: "down" }} label={t("moveDown", { title: song.title })} disabled={i === active.length - 1}>
              <ArrowDown aria-hidden />
            </SongButton>
            <SongButton action={archiveSongAction} locale={locale} id={song.id} label={t("archiveLabel", { title: song.title })}>
              <Archive aria-hidden />
            </SongButton>
          </li>
        ))}
      </ol>

      {archived.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-lg font-medium">{t("archived")}</h2>
          <ul className="divide-y rounded-lg border">
            {archived.map((song) => (
              <li key={song.id} className="flex items-center justify-between gap-2 p-2">
                <span className="text-muted-foreground min-w-0 px-2 text-base">{song.title}</span>
                <form action={restoreSongAction}>
                  <LocaleInput locale={locale} />
                  <input type="hidden" name="id" value={song.id} />
                  <Button type="submit" variant="ghost" aria-label={t("restoreLabel", { title: song.title })}>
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
