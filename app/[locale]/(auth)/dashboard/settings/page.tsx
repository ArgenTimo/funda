import { getTranslations, setRequestLocale } from "next-intl/server";

import { CheckboxField, Field } from "@/components/dashboard/field";
import { FormStatus } from "@/components/dashboard/form-status";
import { LocaleInput } from "@/components/dashboard/locale-input";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import nativeNames from "@/messages/_native-names.json";
import { enabledLocales } from "@/lib/i18n/locales";
import { hasModule, modules } from "@/lib/modules";
import { themes } from "@/lib/theme/theme";
import { saveSettings } from "@/server/actions/auth";
import { requireArtist } from "@/server/auth";

/** Modules that only make sense for a venue account. */
const VENUE_MODULES: readonly string[] = ["venue_tips", "venue_calendar"];

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; error?: string }> };

export default async function SettingsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const actor = await requireArtist(locale);
  const t = await getTranslations("dashboard.settings");
  const tTheme = await getTranslations("theme");
  const shown = modules.filter((name) => actor.role !== "artist" || !VENUE_MODULES.includes(name));

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <FormStatus {...await searchParams} />
      <form action={saveSettings} className="space-y-6">
        <LocaleInput locale={locale} />
        <Field id="settings-locale" label={t("language")}>
          <Select id="settings-locale" name="locale" defaultValue={actor.locale ?? locale}>
            {enabledLocales.map((code) => (
              <option key={code} value={code} lang={code}>
                {nativeNames[code]}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="settings-theme" label={tTheme("label")}>
          <Select id="settings-theme" name="theme" defaultValue={actor.theme}>
            {themes.map((theme) => (
              <option key={theme} value={theme}>
                {tTheme(theme)}
              </option>
            ))}
          </Select>
        </Field>
        <fieldset className="space-y-1">
          <legend className="text-lg font-medium">{t("modules")}</legend>
          <p className="text-muted-foreground pb-2 text-sm">{t("modulesHint")}</p>
          <input type="hidden" name="shownModules" value={shown.join(",")} />
          {shown.map((name) => (
            <div key={name}>
              <CheckboxField id={`module_${name}`} name={`module_${name}`} label={t(`moduleNames.${name}`)} defaultChecked={hasModule(actor, name)} />
              <p className="text-muted-foreground ps-8 text-sm">{t(`moduleHints.${name}`)}</p>
            </div>
          ))}
        </fieldset>
        <Button type="submit" className="w-full sm:w-auto">
          {t("save")}
        </Button>
      </form>
    </section>
  );
}
