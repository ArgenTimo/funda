"use client";

import { Link, usePathname } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

/** The dashboard menu; wraps instead of scrolling so every section is visible on a phone. */
export function SectionNav({ label, items }: { label: string; items: { href: string; text: string; exact?: boolean }[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="border-b">
      <ul className="flex flex-wrap gap-1 py-2">
        {items.map((item) => {
          const current = pathname === item.href || (!item.exact && pathname.startsWith(`${item.href}/`));
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={current ? "page" : undefined}
                className={cn("inline-flex min-h-11 items-center rounded-md px-3 text-base", current ? "bg-secondary font-medium" : "hover:bg-secondary")}
              >
                {item.text}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
