"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./Icon";

export type NavItem = {
  href: string;
  label: string;
  icon: IconName;
  disabled?: boolean;
  hint?: string;
  /** Unread count shown on the item, e.g. new announcements. */
  badge?: number;
  /** Read out with the badge, e.g. "3 unread". */
  badgeLabel?: string;
};

/** Scrolling pill row for mobile. */
export function MobileNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();

  return (
    <nav className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
      {items.map((item) => {
        const active =
          item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        const base = "flex items-center gap-2 shrink-0 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors";

        if (item.disabled) {
          return (
            <span key={item.href} aria-disabled="true" className={`${base} cursor-default text-muted/70`}>
              <Icon name={item.icon} />
              {item.label}
            </span>
          );
        }

        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`${base} ${
              active
                ? "nav-active"
                : "text-muted hover:bg-surface hover:text-foreground"
            }`}
          >
            <Icon name={item.icon} />
            {item.label}
            {item.badge ? (
              <span className="rounded-full bg-bad px-1.5 text-[0.7rem] font-semibold leading-5 text-white">
                {item.badge}
                <span className="sr-only"> {item.badgeLabel}</span>
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
