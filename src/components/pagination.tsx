import Link from "next/link";

/**
 * Prev/next control for a server-rendered list. Page one is the newest
 * page, so "newer" goes left and "older" goes right.
 */
export function Pagination({
  page,
  pageCount,
  totalLabel,
  previousHref,
  nextHref,
}: {
  page: number;
  pageCount: number;
  totalLabel: string;
  previousHref: string | null;
  nextHref: string | null;
}) {
  if (pageCount <= 1) return null;

  return (
    <nav
      aria-label="Pagination"
      className="mt-6 flex items-center justify-between gap-3 border-t border-line pt-4"
    >
      {previousHref ? (
        <Link
          href={previousHref}
          prefetch={false}
          className="text-[13px] font-medium text-ink underline decoration-line underline-offset-4 hover:text-amber-deep"
        >
          ← Newer
        </Link>
      ) : (
        <span aria-hidden="true" />
      )}

      <span className="text-[11px] tabular-nums text-muted">
        {totalLabel} · page {page} of {pageCount}
      </span>

      {nextHref ? (
        <Link
          href={nextHref}
          prefetch={false}
          className="text-[13px] font-medium text-ink underline decoration-line underline-offset-4 hover:text-amber-deep"
        >
          Older →
        </Link>
      ) : (
        <span aria-hidden="true" />
      )}
    </nav>
  );
}
