"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { XpIcon, type IconName } from "@/components/xp-icon";

export const PAGES: Array<{ href: string; label: string; icon: IconName; hint: string }> = [
  { href: "/?period=30d", label: "Overview", icon: "home", hint: "What you played lately" },
  { href: "/library", label: "Library", icon: "library", hint: "Every artist, album and song" },
  { href: "/insights", label: "Insights", icon: "insights", hint: "Your habits, hour by hour" },
  { href: "/discover", label: "Discover", icon: "discover", hint: "Songs to try next" },
  { href: "/wrapped", label: "Wrapped", icon: "wrapped", hint: "Your year, whenever you like" },
  { href: "/search", label: "Search", icon: "search", hint: "Find anything you played" },
];

/** The six pages, used for the taskbar buttons and the desktop icons. */
export function NavLinks({ className, label, size, children }: { className: string; label: string; size: number; children?: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className={className}>
      {PAGES.map((page) => {
        const route = page.href.split("?")[0];
        const active = route === "/" ? pathname === route : pathname.startsWith(route);
        return (
          <Link
            aria-current={active ? "page" : undefined}
            data-active={active || undefined}
            data-page={page.icon}
            href={page.href}
            key={page.href}
            prefetch={false}
          >
            <XpIcon name={page.icon} size={size} />
            <span>{page.label}</span>
          </Link>
        );
      })}
      {children}
    </nav>
  );
}
