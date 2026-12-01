import Link from "next/link";

import { cn } from "@/lib/utils";

export type NavItem = { label: string; href: string };

type NavLinksProps = {
  /** トップ + visible categories in order (from the DB, US-60). */
  items: NavItem[];
  /** href of the current section, used for the active underline */
  activeHref?: string;
  orientation?: "horizontal" | "vertical";
  className?: string;
};

/**
 * Section navigation. Horizontal = masthead bar / mobile scroller,
 * vertical = inside the mobile sheet.
 */
export function NavLinks({ items, activeHref, orientation = "horizontal", className }: NavLinksProps) {
  const horizontal = orientation === "horizontal";

  return (
    <ul className={cn(horizontal ? "flex items-center gap-gutter-md" : "flex flex-col", className)}>
      {items.map((item) => {
        const active = item.href === activeHref;
        return (
          <li key={item.href} className={horizontal ? "shrink-0" : undefined}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "block whitespace-nowrap font-label max-lg:flex max-lg:min-h-11 max-lg:items-center transition-colors duration-state-change ease-state-change",
                horizontal
                  ? "border-b-2 py-gutter-sm text-label-md max-lg:min-w-11 max-lg:justify-center lg:py-gutter-xs"
                  : "border-l-2 py-gutter-sm pl-gutter-md text-title-md",
                active
                  ? cn("text-primary", horizontal ? "border-primary" : "border-primary bg-surface-low")
                  : "border-transparent text-on-surface-variant hover:text-primary"
              )}
            >
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
