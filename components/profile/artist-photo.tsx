import { getTranslations } from "next-intl/server";

const initial = (name: string) => Array.from(name.trim())[0]?.toLocaleUpperCase() ?? "";

/**
 * The artist's photo: an address the artist typed, any host, so no image optimizer in between. A
 * background over the initial: if the address stops working, the circle shows the initial, not a
 * broken image with clipped alt text.
 */
export async function ArtistPhoto({ url, name }: { url: string; name: string }) {
  const t = await getTranslations("profile");
  return (
    <div
      role="img"
      aria-label={t("photoAlt", { name })}
      className="bg-muted text-muted-foreground flex size-40 items-center justify-center rounded-full bg-cover bg-center text-5xl font-semibold"
      style={{ backgroundImage: `url(${JSON.stringify(url)})` }}
    >
      <span aria-hidden="true">{initial(name)}</span>
    </div>
  );
}
