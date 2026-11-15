import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-5 py-12">
      <div className="w-full max-w-[420px] text-center">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber">
          Page not found
        </p>
        <h1 className="mt-2 font-display text-3xl leading-tight">
          That page isn&rsquo;t in the book.
        </h1>
        <p className="mt-2 text-sm text-muted">
          The date may be wrong, or the day hasn&rsquo;t happened yet.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex h-11 items-center rounded-xl bg-ink px-5 text-sm font-medium text-paper transition-colors hover:bg-ink-soft"
        >
          Back to today
        </Link>
      </div>
    </main>
  );
}
