import { getTranslations } from "next-intl/server";

/** The outcome of the last form post, carried in the query string by the server action. */
export async function FormStatus({ status, error }: { status?: string; error?: string }) {
  const t = await getTranslations("dashboard.feedback");
  if (error) {
    const key = `errors.${error}`;
    return (
      <p role="alert" data-form-status className="border-destructive text-destructive rounded-md border px-3 py-2 text-base">
        {t.has(key) ? t(key) : t("errors.generic")}
      </p>
    );
  }
  if (status === "saved") {
    return (
      <p role="status" data-form-status className="bg-secondary rounded-md px-3 py-2 text-base">
        {t("saved")}
      </p>
    );
  }
  return null;
}
