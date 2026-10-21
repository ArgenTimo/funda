import { getTranslations } from "next-intl/server";

import { qrPngDataUrl, qrSvg } from "@/lib/qr";

// One printable code on a dashboard QR page: the image, the address it carries, and downloads. The
// image stays black on white in the dark theme too, because a phone camera needs the contrast.

type Props = { url: string; title: string; hint: string; fileName: string };

export async function QrCard({ url, title, hint, fileName }: Props) {
  const t = await getTranslations("dashboard.qr");
  const [svg, png] = await Promise.all([qrSvg(url), qrPngDataUrl(url)]);
  const svgHref = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

  return (
    <li className="space-y-3 rounded-lg border p-4" data-qr={url}>
      <h2 className="text-xl font-semibold">{title}</h2>
      <p className="text-muted-foreground text-base">{hint}</p>
      {/* The markup comes from the qrcode library drawing our own address, not from anyone's input. */}
      <div role="img" aria-label={t("imageAlt", { title })} className="size-60 rounded-md bg-white [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: svg }} />
      <p className="text-base break-all">
        <a href={url} className="underline underline-offset-4">
          {url}
        </a>
      </p>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        <a href={png} download={`${fileName}.png`} className="inline-flex min-h-11 items-center text-base font-medium underline underline-offset-4">
          {t("downloadPng")}
        </a>
        <a href={svgHref} download={`${fileName}.svg`} className="inline-flex min-h-11 items-center text-base font-medium underline underline-offset-4">
          {t("downloadSvg")}
        </a>
      </div>
    </li>
  );
}
