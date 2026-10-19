import { getTranslations, setRequestLocale } from "next-intl/server";

import { ActionForm } from "@/components/dashboard/action-form";
import { CheckboxField, Field } from "@/components/dashboard/field";
import { FormStatus } from "@/components/dashboard/form-status";
import { LocaleInput } from "@/components/dashboard/locale-input";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { saveProfile } from "@/server/actions/dashboard";
import { requireArtist } from "@/server/auth";
import { getDb } from "@/server/db";
import { getArtist, SOCIAL_KEYS } from "@/server/services/profile";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; error?: string }> };

export default async function ProfilePage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const artist = await getArtist(getDb(), await requireArtist(locale));
  const t = await getTranslations("dashboard.profile");
  const socials = artist.socials as Record<string, string | undefined>;

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <FormStatus {...await searchParams} />
      <ActionForm action={saveProfile} className="space-y-5">
        <LocaleInput locale={locale} />
        <Field id="displayName" label={t("displayName")}>
          <Input id="displayName" name="displayName" defaultValue={artist.displayName} required maxLength={80} />
        </Field>
        <Field id="tagline" label={t("tagline")} hint={t("taglineHint")}>
          <Input id="tagline" name="tagline" defaultValue={artist.tagline ?? ""} maxLength={120} />
        </Field>
        <Field id="bio" label={t("bio")}>
          <Textarea id="bio" name="bio" defaultValue={artist.bio ?? ""} maxLength={2000} rows={5} />
        </Field>
        <Field id="kind" label={t("kind")}>
          <Select id="kind" name="kind" defaultValue={artist.kind}>
            {(["bar", "street", "both"] as const).map((kind) => (
              <option key={kind} value={kind}>
                {t(`kinds.${kind}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="photoUrl" label={t("photoUrl")} hint={t("urlHint")}>
          <Input id="photoUrl" name="photoUrl" type="url" inputMode="url" pattern="https://.+" defaultValue={artist.photoUrl ?? ""} />
        </Field>
        <Field id="videoUrl" label={t("videoUrl")} hint={t("urlHint")}>
          <Input id="videoUrl" name="videoUrl" type="url" inputMode="url" pattern="https://.+" defaultValue={artist.videoUrl ?? ""} />
        </Field>
        <div className="space-y-2">
          <CheckboxField id="useAccent" name="useAccent" label={t("useAccent")} defaultChecked={artist.accentColor !== null} />
          <Field id="accentColor" label={t("accentColor")}>
            <Input id="accentColor" name="accentColor" type="color" defaultValue={artist.accentColor ?? "#171717"} className="h-11 w-24 p-1" />
          </Field>
        </div>
        <Field id="termsText" label={t("termsText")} hint={t("termsHint")}>
          <Textarea id="termsText" name="termsText" defaultValue={artist.termsText ?? ""} maxLength={500} rows={3} />
        </Field>
        <fieldset className="space-y-4">
          <legend className="text-lg font-medium">{t("socials")}</legend>
          {SOCIAL_KEYS.map((key) => (
            <Field key={key} id={`social_${key}`} label={t(`social.${key}`)}>
              <Input
                id={`social_${key}`}
                name={`social_${key}`}
                defaultValue={socials[key] ?? ""}
                maxLength={200}
                {...(key === "website" ? { type: "url", inputMode: "url" as const, pattern: "https://.+" } : {})}
              />
            </Field>
          ))}
        </fieldset>
        <Button type="submit" className="w-full sm:w-auto">
          {t("save")}
        </Button>
      </ActionForm>
    </section>
  );
}
