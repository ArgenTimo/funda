// The boundary where form input becomes typed values (input-validation-boundary skill). Rejections
// name the field as a message key and never echo the value.
import { z } from "zod";

import { isCurrency, parseAmount, type CurrencyCode } from "@/lib/domain/currency";
import { parseDuration, zonedLocalToUtc } from "@/lib/time";

export class FormError extends Error {
  /** `field` is the input to point at; `reason` picks a more precise message than the field's own. */
  constructor(
    readonly field: string,
    readonly reason?: string,
  ) {
    super(`invalid ${field}`);
    this.name = "FormError";
  }
}

/** FormData → plain object of strings; checkboxes become "on" or absent. */
export function formObject(form: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of form.entries()) if (typeof value === "string") out[key] = value;
  return out;
}

export function parseForm<T extends z.ZodType>(schema: T, form: FormData): z.infer<T> {
  const result = schema.safeParse(formObject(form));
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const reason = issue?.code === "custom" ? (issue.params as { reason?: string } | undefined)?.reason : undefined;
  throw new FormError(String(issue?.path[0] ?? "form"), reason);
}

const trimmed = (max: number) => z.string().trim().max(max);

/** Optional text: absent or empty means "clear it" (null). */
export const optionalText = (max: number) =>
  trimmed(max)
    .optional()
    .transform((v) => (v === undefined || v === "" ? null : v));
export const requiredText = (max: number) => trimmed(max).min(1);

export const optionalUrl = z
  .string()
  .trim()
  .max(500)
  .optional()
  .transform((v) => (v === undefined || v === "" ? null : v))
  .refine((v) => v === null || /^https:\/\/[^\s]+$/.test(v), "https");

export const checkbox = z
  .string()
  .optional()
  .transform((v) => v === "on");

export const uuid = z.string().uuid();

export const currencyCode = z
  .string()
  .trim()
  .refine((v): v is CurrencyCode => isCurrency(v), "currency")
  .transform((v) => v as CurrencyCode);

export const accentColor = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v === undefined || v === "" ? null : v.toLowerCase()))
  .refine((v) => v === null || /^#[0-9a-f]{6}$/.test(v), "color");

export const durationSeconds = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (v === undefined || v === "") return null;
    const seconds = parseDuration(v);
    if (seconds === null || seconds > 60 * 60) ctx.addIssue({ code: "custom", message: "duration" });
    return seconds;
  });

export const localDateTime = z.string().transform((v, ctx) => {
  const instant = zonedLocalToUtc(v);
  if (!instant) ctx.addIssue({ code: "custom", message: "datetime" });
  return instant as Date;
});

export const optionalLocalDateTime = z
  .string()
  .optional()
  .transform((v, ctx) => {
    if (v === undefined || v.trim() === "") return null;
    const instant = zonedLocalToUtc(v);
    if (!instant) ctx.addIssue({ code: "custom", message: "datetime" });
    return instant;
  });

/** An amount typed in `currency`, returned in minor units; empty → null. */
export function amountIn(currency: CurrencyCode, value: string | undefined, field: string): number | null {
  if (value === undefined || value.trim() === "") return null;
  const minor = parseAmount(value, currency);
  if (minor === null) throw new FormError(field);
  return minor;
}
