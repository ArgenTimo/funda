import { getTranslations } from "next-intl/server";

import { LocaleInput } from "@/components/dashboard/locale-input";
import { SectionNav } from "@/components/dashboard/section-nav";
import { Button } from "@/components/ui/button";
import { Link } from "@/lib/i18n/navigation";
import { signOut } from "@/server/actions/auth";
import { requireVenue } from "@/server/auth";

// The venue's dashboard (docs/01 "Venue — dashboard"): in v0.1 only what via_venue shows need — the
// money that arrived for artists, the cash handed to them, the venue's own tips and its payout details.
export default async function VenueLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const actor = await requireVenue(locale);
  const t = await getTranslations("venue");
  const items = [
    { href: "/venue", text: t("sections.home"), exact: true },
    { href: "/venue/tips", text: t("sections.tips") },
    { href: "/venue/payouts", text: t("sections.payouts") },
  ];

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-4">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b py-2">
        <Link href="/venue" className="inline-flex min-h-11 items-center text-lg font-semibold">
          {actor.venueName}
        </Link>
        <form action={signOut}>
          <LocaleInput locale={locale} />
          <Button type="submit" variant="ghost">
            {t("signOut")}
          </Button>
        </form>
      </header>
      <SectionNav label={t("navLabel")} items={items} />
      <main className="flex-1 py-6">{children}</main>
    </div>
  );
}
