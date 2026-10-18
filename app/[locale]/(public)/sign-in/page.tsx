import { getTranslations, setRequestLocale } from "next-intl/server";

import { LocaleInput } from "@/components/dashboard/locale-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { signIn } from "@/server/actions/auth";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ sent?: string; error?: string }>;
};

const ERRORS = ["email", "rate_limited", "link", "no_access"] as const;

export default async function SignInPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { sent, error } = await searchParams;
  const t = await getTranslations("signIn");
  const errorKey = ERRORS.find((e) => e === error);

  return (
    <section className="space-y-6">
      <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
      <p className="text-muted-foreground text-base">{t("lead")}</p>
      {sent ? (
        <p role="status" className="bg-secondary rounded-md px-3 py-3 text-base">
          {t("sent")}
        </p>
      ) : null}
      {errorKey ? (
        <p role="alert" className="border-destructive text-destructive rounded-md border px-3 py-2 text-base">
          {t(`errors.${errorKey}`)}
        </p>
      ) : null}
      <form action={signIn} className="space-y-4">
        <LocaleInput locale={locale} />
        <div className="space-y-1.5">
          <label htmlFor="email" className="block text-base font-medium">
            {t("email")}
          </label>
          <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required />
        </div>
        <Button type="submit" className="w-full">
          {t("submit")}
        </Button>
      </form>
    </section>
  );
}
