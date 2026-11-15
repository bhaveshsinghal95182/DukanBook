import Link from "next/link";
import type { ReactNode } from "react";

export const inputClass =
  "h-11 w-full rounded-xl border border-line bg-paper/60 px-3 text-sm text-ink transition-colors placeholder:text-muted/50 focus:border-amber focus:bg-surface focus:outline-none focus:ring-2 focus:ring-amber/15";

export const textareaClass =
  "min-h-20 w-full rounded-xl border border-line bg-paper/60 px-3 py-2.5 text-sm text-ink transition-colors placeholder:text-muted/50 focus:border-amber focus:bg-surface focus:outline-none focus:ring-2 focus:ring-amber/15";

export const selectClass =
  "h-11 w-full appearance-none rounded-xl border border-line bg-paper/60 px-3 text-sm text-ink transition-colors focus:border-amber focus:bg-surface focus:outline-none focus:ring-2 focus:ring-amber/15";

export const primaryButtonClass =
  "inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-ink px-5 text-sm font-medium text-paper transition-colors hover:bg-ink-soft disabled:cursor-not-allowed disabled:opacity-60";

export const secondaryButtonClass =
  "inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-medium text-ink transition-colors hover:border-ink/25 hover:bg-paper disabled:opacity-60";

export const dangerButtonClass =
  "inline-flex h-10 items-center justify-center rounded-xl border border-danger/30 bg-danger/5 px-4 text-sm font-medium text-danger transition-colors hover:bg-danger/10 disabled:opacity-60";

export function Page({
  children,
  wide = false,
}: {
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className={`mx-auto w-full ${
        wide ? "max-w-[1040px]" : "max-w-[840px]"
      } px-4 pb-28 pt-7 sm:px-6 sm:pt-10 sm:pb-16`}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber">
          {eyebrow}
        </p>
        <h1 className="mt-1.5 font-display text-[1.9rem] leading-tight tracking-tight sm:text-[2.3rem]">
          {title}
        </h1>
        {description ? (
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}

export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-2xl border border-line bg-surface p-4 sm:p-5 ${className}`}
    >
      {children}
    </section>
  );
}

export function SectionTitle({
  children,
  right,
}: {
  children: ReactNode;
  right?: ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">
        {children}
      </h2>
      {right ? <span className="text-[11px] text-muted/70">{right}</span> : null}
    </div>
  );
}

const toneClass = {
  ink: "text-ink",
  good: "text-good",
  danger: "text-danger",
  amber: "text-amber-deep",
  muted: "text-muted",
} as const;

export type Tone = keyof typeof toneClass;

export function Stat({
  label,
  value,
  hint,
  tone = "ink",
  size = "md",
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: Tone;
  size?: "md" | "lg";
}) {
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
        {label}
      </p>
      <p
        className={`mt-1 font-display tabular-nums ${
          size === "lg" ? "text-[1.65rem] leading-tight" : "text-xl leading-tight"
        } ${toneClass[tone]}`}
      >
        {value}
      </p>
      {hint ? <p className="mt-0.5 text-[11px] text-muted">{hint}</p> : null}
    </div>
  );
}

const badgeTone = {
  neutral: "border-line bg-paper text-muted",
  amber: "border-amber/30 bg-amber-soft/60 text-amber-deep",
  good: "border-good/25 bg-good/10 text-good",
  danger: "border-danger/25 bg-danger/10 text-danger",
} as const;

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: keyof typeof badgeTone;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-medium uppercase tracking-[0.08em] ${badgeTone[tone]}`}
    >
      {children}
    </span>
  );
}

export function Field({
  label,
  htmlFor,
  hint,
  children,
  className = "",
}: {
  label: string;
  htmlFor?: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label
        htmlFor={htmlFor}
        className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted"
      >
        {label}
      </label>
      <div className="mt-1.5">{children}</div>
      {hint ? <p className="mt-1 text-[11px] text-muted">{hint}</p> : null}
    </div>
  );
}

export function FormMessage({ state }: { state: { status: string; message?: string } }) {
  if (state.status === "idle" || !state.message) return null;
  const isError = state.status === "error";
  return (
    <p
      role={isError ? "alert" : "status"}
      className={`rounded-xl border px-3 py-2 text-[13px] leading-snug ${
        isError
          ? "border-danger/25 bg-danger/5 text-danger"
          : "border-good/25 bg-good/5 text-good"
      }`}
    >
      {state.message}
    </p>
  );
}

export function Empty({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-surface/60 p-8 text-center">
      <p className="font-display text-xl">{title}</p>
      <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">
        {description}
      </p>
      {children ? <div className="mt-5">{children}</div> : null}
    </div>
  );
}

export function RowLink({
  href,
  children,
  className = "",
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link
      href={href}
      prefetch={false}
      className={`-mx-2 flex items-center justify-between gap-4 rounded-xl px-2 py-3 transition-colors hover:bg-paper/80 ${className}`}
    >
      {children}
    </Link>
  );
}
