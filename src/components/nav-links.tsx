"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type NavItem = {
  href: string;
  label: string;
  active: (pathname: string) => boolean;
};

const items: NavItem[] = [
  { href: "/", label: "Today", active: (p) => p === "/" },
  {
    href: "/close",
    label: "Close",
    active: (p) => p.startsWith("/close"),
  },
  {
    href: "/expenses",
    label: "Expenses",
    active: (p) => p.startsWith("/expenses"),
  },
  {
    href: "/vendors",
    label: "Vendors",
    active: (p) => p.startsWith("/vendors"),
  },
  { href: "/cash", label: "Cash", active: (p) => p.startsWith("/cash") },
  {
    href: "/reports",
    label: "Reports",
    active: (p) => p.startsWith("/reports"),
  },
  {
    href: "/settings",
    label: "Settings",
    active: (p) => p.startsWith("/settings"),
  },
];

export function NavLinks() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Main"
      className="hidden items-center gap-0.5 rounded-full border border-line bg-surface/70 p-1 md:flex"
    >
      {items.map((item) => {
        const isActive = item.active(pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            prefetch={false}
            aria-current={isActive ? "page" : undefined}
            className={`rounded-full px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
              isActive ? "bg-ink text-paper shadow-sm" : "text-muted hover:text-ink"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function MobileNav() {
  const pathname = usePathname();
  const mobileItems = items.filter((item) =>
    ["/", "/close", "/expenses", "/vendors", "/cash"].includes(item.href),
  );

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
    >
      <div className="mx-auto flex max-w-md items-stretch justify-between px-2">
        {mobileItems.map((item) => {
          const isActive = item.active(pathname);
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={false}
              aria-current={isActive ? "page" : undefined}
              className={`flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium transition-colors ${
                isActive ? "text-ink" : "text-muted"
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-1 w-6 rounded-full transition-colors ${
                  isActive ? "bg-amber" : "bg-transparent"
                }`}
              />
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
