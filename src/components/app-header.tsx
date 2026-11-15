import Link from "next/link";

import { LogoMark } from "@/components/logo-mark";
import { NavLinks } from "@/components/nav-links";

export function AppHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-line/80 bg-paper/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1040px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link
          href="/"
          aria-label="DukanBook, today"
          className="flex items-center gap-2.5 rounded-full"
        >
          <LogoMark className="h-8 w-8" />
          <span className="font-display text-[21px] font-semibold leading-none tracking-tight">
            DukanBook
          </span>
        </Link>
        <NavLinks />
        <Link
          href="/settings"
          className="rounded-full border border-line bg-surface/70 px-3 py-1.5 text-[12.5px] font-medium text-muted transition-colors hover:text-ink md:hidden"
        >
          Settings
        </Link>
      </div>
    </header>
  );
}
