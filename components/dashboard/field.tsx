import type { ReactNode } from "react";

/** A labelled form control; `id` ties the label to the control for screen readers and taps. */
export function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-base font-medium">
        {label}
      </label>
      {children}
      {hint ? <p className="text-muted-foreground text-sm">{hint}</p> : null}
    </div>
  );
}

export function CheckboxField({ id, name, label, defaultChecked }: { id: string; name: string; label: string; defaultChecked?: boolean }) {
  return (
    <label htmlFor={id} className="flex min-h-11 items-center gap-3 text-base">
      <input id={id} name={name} type="checkbox" defaultChecked={defaultChecked} className="size-5 accent-current" />
      {label}
    </label>
  );
}
