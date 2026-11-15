export default function BookLoading() {
  return (
    <div className="mx-auto w-full max-w-[640px] px-4 pb-16 pt-8 sm:px-5 sm:pt-10">
      <div className="h-2.5 w-24 animate-pulse rounded-full bg-line" />
      <div className="mt-3 h-9 w-64 animate-pulse rounded-lg bg-line" />

      <div className="mt-8 space-y-3">
        <div className="h-24 animate-pulse rounded-2xl border border-line bg-surface/70" />
        <div className="h-44 animate-pulse rounded-2xl border border-line bg-surface/70" />
        <div className="h-32 animate-pulse rounded-2xl border border-line bg-surface/70" />
      </div>
    </div>
  );
}
