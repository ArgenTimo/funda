"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";

/**
 * A destructive submit that needs a second tap: the first one turns it into "Tap again to …".
 * Without JavaScript it submits on the first tap.
 */
export function ConfirmButton({ label, confirmLabel, ariaLabel, confirmAriaLabel }: { label: string; confirmLabel: string; ariaLabel?: string; confirmAriaLabel?: string }) {
  const [armed, setArmed] = useState(false);
  return (
    <Button
      type="submit"
      variant={armed ? "destructive" : "ghost"}
      aria-label={armed ? (confirmAriaLabel ?? confirmLabel) : ariaLabel}
      onClick={(event) => {
        if (!armed) {
          event.preventDefault();
          setArmed(true);
        }
      }}
      onBlur={() => setArmed(false)}
    >
      {armed ? confirmLabel : label}
    </Button>
  );
}
