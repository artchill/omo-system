"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./Icon";

/* ── Types ────────────────────────────────────────────────── */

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

interface SidebarProps {
  items: NavItem[];
  user: { name: string; role: string; initials: string };
  labels: { signOut: string; collapse: string; expand: string };
  logoutAction: () => void;
  /** Sits above the user block — currently the theme switcher. */
  footerSlot: React.ReactNode;
}

/* ── Component ────────────────────────────────────────────── */

export function Sidebar({ items, user, labels, logoutAction, footerSlot }: SidebarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const pathname = usePathname();

  const toggle = useCallback(() => setCollapsed((c) => !c), []);

  /* Ctrl+B / ⌘B keyboard shortcut */
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "b") {
        e.preventDefault();
        toggle();
      }
    }
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [toggle]);

  // self-start: in the page's flex row every child stretches to the row's
  // height by default, and a sticky box as tall as the page has nowhere to
  // stick. Kept to its own height, it stays in view while the page scrolls.
  // (Sticky also makes it the positioning parent of the collapse knob.)
  return (
    <div className="sticky top-4 m-4 mr-0 hidden shrink-0 self-start md:block" style={{ width: collapsed ? 72 : 256, transition: "width 0.5s cubic-bezier(0.32,1,0.16,1)" }}>
      {/* Collapse toggle — sits outside the aside so it's never clipped */}
      <button
        onClick={toggle}
        aria-expanded={!collapsed}
        aria-label={collapsed ? labels.expand : labels.collapse}
        aria-keyshortcuts="Meta+B"
        className="knob absolute -right-3 top-8 z-20 grid size-7 place-items-center rounded-full transition-all"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="size-3.5 transition-transform duration-300"
          style={{ transform: collapsed ? "rotate(180deg)" : undefined }}
        >
          <path d="M15 18l-6-6 6-6" />
        </svg>
      </button>

      <aside className="sidebar-glass flex h-[calc(100vh-2rem)] flex-col">
      {/* Brand */}
      <div className="flex items-center px-4 pb-5 pt-5">
        <Link href="/" aria-label="Winning OMO" className={`flex h-9 items-center overflow-hidden ${collapsed ? "w-full justify-center" : ""}`}>
          <span className={`whitespace-nowrap font-bold tracking-tight ${collapsed ? "text-sm" : "text-lg"}`}>
            {collapsed ? "OMO" : "Winning OMO"}
          </span>
        </Link>
      </div>

      {/* Nav items */}
      <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto overflow-x-hidden px-2.5">
        {items.map((item) => {
          const active =
            item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);

          if (item.disabled) {
            return (
              <span
                key={item.href}
                aria-disabled="true"
                className="sidebar-nav-item cursor-default text-muted/70"
                title={collapsed ? item.label : undefined}
              >
                <Icon name={item.icon} className="size-[1.15rem] shrink-0" />
                <span className={`sidebar-label ${collapsed ? "sidebar-label-hidden" : ""}`}>
                  {item.label}
                </span>
              </span>
            );
          }

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              title={collapsed ? item.label : undefined}
              className={`sidebar-nav-item ${
                active
                  ? "nav-active"
                  : "text-muted hover:bg-surface-strong hover:text-foreground"
              }`}
            >
              <span className="relative shrink-0">
                <Icon name={item.icon} className="size-[1.15rem]" />
                {item.badge ? (
                  <span aria-hidden="true" className={`absolute -right-1 -top-1 size-2 rounded-full bg-bad ${collapsed ? "" : "hidden"}`} />
                ) : null}
              </span>
              <span className={`sidebar-label ${collapsed ? "sidebar-label-hidden" : ""}`}>
                {item.label}
              </span>
              {item.badge ? (
                <span
                  className={`ml-auto rounded-full bg-bad px-1.5 text-[0.7rem] font-semibold leading-5 text-white ${collapsed ? "sr-only" : ""}`}
                >
                  {item.badge}
                  <span className="sr-only"> {item.badgeLabel}</span>
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      {/* Bottom: language + user + logout */}
      <div className="mt-auto space-y-3 px-2.5 pb-4">
        {/* Language switcher — hide in collapsed */}
        <div className={`sidebar-label overflow-hidden ${collapsed ? "sidebar-label-hidden" : ""}`}>
          {footerSlot}
        </div>

        {/* Divider */}
        <div className="border-t border-edge" />

        {/* User */}
        <Link
          href="/account"
          title={collapsed ? user.name : undefined}
          className="flex items-center gap-3 overflow-hidden rounded-xl px-2 py-2 hover:bg-surface-strong"
        >
          <span
            aria-hidden="true"
            className="grid size-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blue-500 to-cyan-400 text-[0.65rem] font-bold text-on-accent"
          >
            {user.initials}
          </span>
          <span className={`sidebar-label min-w-0 leading-tight ${collapsed ? "sidebar-label-hidden" : ""}`}>
            <span className="block truncate text-sm font-medium">{user.name}</span>
            <span className="block truncate text-[0.7rem] text-muted">{user.role}</span>
          </span>
        </Link>

        {/* Sign out */}
        <form action={logoutAction}>
          <button
            type="submit"
            title={collapsed ? labels.signOut : undefined}
            className="sidebar-nav-item w-full text-muted hover:bg-surface-strong hover:text-foreground"
          >
            <Icon name="logout" className="size-[1.15rem] shrink-0" />
            <span className={`sidebar-label ${collapsed ? "sidebar-label-hidden" : ""}`}>
              {labels.signOut}
            </span>
          </button>
        </form>
      </div>
    </aside>
    </div>
  );
}
