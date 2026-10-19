"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";

type Result = { error: string; field: string } | void;

/**
 * A dashboard form that keeps what was typed when the server refuses it. The fields are rendered on
 * the server and passed in as children; this component only sends the FormData and shows the answer.
 * Without JavaScript the form posts normally and the server redirects with the error instead.
 */
export function ActionForm({ action, children, className }: { action: (form: FormData) => Promise<Result>; children: ReactNode; className?: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<{ error: string; field: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    data.set("_js", "1");
    for (const element of Array.from(form.querySelectorAll("[aria-invalid]"))) element.removeAttribute("aria-invalid");
    // The banner from the previous post ("Saved.") no longer describes this one.
    for (const banner of Array.from(document.querySelectorAll<HTMLElement>("[data-form-status]"))) banner.hidden = true;
    startTransition(async () => {
      const result = await action(data);
      if (!result) return;
      setError(result);
      const field = form.elements.namedItem(result.field);
      if (field instanceof HTMLElement) {
        field.setAttribute("aria-invalid", "true");
        field.focus();
      }
    });
  }

  return (
    <form ref={formRef} action={action as (form: FormData) => Promise<void>} onSubmit={onSubmit} className={className} aria-busy={pending}>
      {error ? (
        <p role="alert" className="border-destructive text-destructive rounded-md border px-3 py-2 text-base">
          {error.error}
        </p>
      ) : null}
      <fieldset disabled={pending} className="contents">
        {children}
      </fieldset>
    </form>
  );
}
