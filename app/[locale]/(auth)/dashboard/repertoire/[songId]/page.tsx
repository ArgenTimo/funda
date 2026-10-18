import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { ActionForm } from "@/components/dashboard/action-form";
import { FormStatus } from "@/components/dashboard/form-status";
import { LocaleInput } from "@/components/dashboard/locale-input";
import { SongFields } from "@/components/dashboard/song-fields";
import { Button } from "@/components/ui/button";
import { Link } from "@/lib/i18n/navigation";
import { saveSong } from "@/server/actions/dashboard";
import { requireArtist } from "@/server/auth";
import { getDb } from "@/server/db";
import { NotFoundError } from "@/server/services/actor";
import { getSong } from "@/server/services/songs";

type Props = { params: Promise<{ locale: string; songId: string }>; searchParams: Promise<{ status?: string; error?: string }> };

export default async function SongPage({ params, searchParams }: Props) {
  const { locale, songId } = await params;
  setRequestLocale(locale);
  const actor = await requireArtist(locale);
  const song = await getSong(getDb(), actor, songId).catch((error: unknown) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  const t = await getTranslations("dashboard.repertoire");

  return (
    <section className="space-y-6">
      <Link href="/dashboard/repertoire" className="text-muted-foreground inline-flex min-h-11 items-center text-base">
        {t("back")}
      </Link>
      <h1 className="text-2xl font-semibold">{song.title}</h1>
      <FormStatus {...await searchParams} />
      <ActionForm action={saveSong} className="space-y-5">
        <LocaleInput locale={locale} />
        <input type="hidden" name="id" value={song.id} />
        <SongFields values={song} withLyrics locale={locale} />
        <Button type="submit" className="w-full sm:w-auto">
          {t("save")}
        </Button>
      </ActionForm>
    </section>
  );
}
