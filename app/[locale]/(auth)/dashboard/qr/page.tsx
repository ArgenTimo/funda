import { headers } from "next/headers";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { QrCard } from "@/components/dashboard/qr-card";
import { isLoopback, qrOrigin } from "@/lib/http/origin";
import { requireArtist } from "@/server/auth";
import { getDb } from "@/server/db";
import { getArtist } from "@/server/services/profile";
import { artistShortLinks } from "@/server/services/short-links";

// The artist's QR codes (docs/01 "QR codes and where they lead"): one per public page whose module is
// on. Each carries a short /q/ address, so a printed card keeps working if the page moves.
export default async function QrPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const actor = await requireArtist(locale);
  const db = getDb();
  const [links, { slug }, t, origin] = await Promise.all([artistShortLinks(db, actor), getArtist(db, actor), getTranslations("dashboard.qr"), headers().then(qrOrigin)]);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="text-muted-foreground text-base">{t("lead")}</p>
      {isLoopback(origin) ? <p className="border-s-4 border-amber-500 ps-3 text-base">{t("localOnly")}</p> : null}
      {links.length === 0 ? <p className="text-base">{t("none")}</p> : null}
      <ul className="space-y-4">
        {links.map((link) => (
          <QrCard key={link.kind} url={`${origin}/q/${link.code}`} title={t(`kinds.${link.kind}.title`)} hint={t(`kinds.${link.kind}.hint`)} fileName={`${slug}-${link.kind.replace("artist_", "")}`} />
        ))}
      </ul>
    </div>
  );
}
