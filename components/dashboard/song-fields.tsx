import { getTranslations } from "next-intl/server";

import { CheckboxField, Field } from "@/components/dashboard/field";
import { Input, Textarea } from "@/components/ui/input";
import { toLocaleInputValue } from "@/lib/domain/currency";
import { formatDuration } from "@/lib/time";

type SongValues = {
  title?: string;
  originalArtist?: string | null;
  key?: string | null;
  durationSec?: number | null;
  lyricsChords?: string | null;
  spotifyUrl?: string | null;
  requestable?: boolean;
  minRequestAmountUsd?: number | null;
};

/** The song form's fields, shared by "add" and "edit". Server-rendered: the lyrics never ship in JS. */
export async function SongFields({ values = {}, withLyrics, locale }: { values?: SongValues; withLyrics: boolean; locale: string }) {
  const t = await getTranslations("dashboard.repertoire");
  return (
    <>
      <Field id="title" label={t("songTitle")}>
        <Input id="title" name="title" defaultValue={values.title ?? ""} required maxLength={200} />
      </Field>
      <Field id="originalArtist" label={t("originalArtist")}>
        <Input id="originalArtist" name="originalArtist" defaultValue={values.originalArtist ?? ""} maxLength={200} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field id="key" label={t("key")}>
          <Input id="key" name="key" defaultValue={values.key ?? ""} maxLength={12} />
        </Field>
        <Field id="duration" label={t("duration")} hint={t("durationHint")}>
          <Input id="duration" name="duration" inputMode="numeric" pattern="\d{1,3}:[0-5]\d|\d{1,5}" defaultValue={values.durationSec ? formatDuration(values.durationSec) : ""} />
        </Field>
      </div>
      {withLyrics ? (
        <Field id="lyricsChords" label={t("lyricsChords")} hint={t("lyricsHint")}>
          <Textarea id="lyricsChords" name="lyricsChords" defaultValue={values.lyricsChords ?? ""} rows={14} className="font-mono text-base" />
        </Field>
      ) : null}
      <Field id="spotifyUrl" label={t("spotifyUrl")}>
        <Input id="spotifyUrl" name="spotifyUrl" type="url" inputMode="url" pattern="https://.+" defaultValue={values.spotifyUrl ?? ""} />
      </Field>
      <CheckboxField id="requestable" name="requestable" label={t("requestable")} defaultChecked={values.requestable ?? true} />
      <Field id="minRequestAmountUsd" label={t("minRequestAmountUsd")} hint={t("minRequestHint")}>
        <Input
          id="minRequestAmountUsd"
          name="minRequestAmountUsd"
          inputMode="decimal"
          defaultValue={values.minRequestAmountUsd != null ? toLocaleInputValue(values.minRequestAmountUsd, "USD", locale) : ""}
        />
      </Field>
    </>
  );
}
