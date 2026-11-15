"use client";

export default function BookError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto w-full max-w-[520px] px-5 py-20 text-center">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber">
        Something went wrong
      </p>
      <h1 className="mt-2 font-display text-3xl leading-tight">
        The book didn&rsquo;t open.
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Check the database connection, then try again.
      </p>
      <button
        type="button"
        onClick={reset}
        className="mt-6 h-11 rounded-xl bg-ink px-5 text-sm font-medium text-paper transition-colors hover:bg-ink-soft"
      >
        Try again
      </button>
    </div>
  );
}
