import type { Metadata } from "next";
import Link from "next/link";

import {
  Card,
  Page,
  PageHeader,
  RowLink,
  SectionTitle,
  Stat,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { getDailyExpenseTotal } from "@/lib/data/daily-expenses";
import {
  getReconciliation,
  listReconciliations,
} from "@/lib/data/reconciliations";
import { formatDate, formatShortDate, todayISO } from "@/lib/dates";
import { formatPaise } from "@/lib/money";

export const metadata: Metadata = { title: "Today" };

export default async function TodayPage() {
  await requireSession();

  const today = todayISO();

  const [record, recent, expensesToday] = await Promise.all([
    getReconciliation(today),
    listReconciliations(14),
    getDailyExpenseTotal(today),
  ]);

  return (
    <Page>
      <PageHeader
        eyebrow={formatDate(today)}
        title="Today"
        description="The drawer, the day's expenses, and the cash in hand after the split."
        actions={
          <Link href="/close" className={primaryButtonClass}>
            Close the day
          </Link>
        }
      />

      <Card className="mt-6">
        <SectionTitle right={record ? "Saved" : "Not closed yet"}>
          Drawer
        </SectionTitle>
        <div className="mt-4 grid gap-5 sm:grid-cols-3">
          <Stat
            label="Closing drawer"
            value={record ? formatPaise(record.closingDrawerPaise) : "—"}
            size="lg"
            tone="ink"
          />
          <Stat
            label="Expenses today"
            value={formatPaise(expensesToday)}
            size="lg"
          />
          <Stat
            label="Sales today"
            value={record ? formatPaise(record.salesPaise) : "—"}
            hint="CIH3 − previous CIH3 + expenses"
            tone="amber"
            size="lg"
          />
        </div>
        {!record ? (
          <Link href="/close" className={`${primaryButtonClass} mt-5`}>
            Enter today&rsquo;s closing
          </Link>
        ) : (
          <Link
            href={`/close/${today}`}
            className={`${secondaryButtonClass} mt-5`}
          >
            Open today&rsquo;s sheet
          </Link>
        )}
      </Card>

      <Card className="mt-5">
        <SectionTitle right={record ? "Saved today" : "Not entered yet"}>
          Cash in hand
        </SectionTitle>
        <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3">
          <Stat label="CIH 1" value={record ? formatPaise(record.cih1Paise) : "—"} size="lg" />
          <Stat label="CIH 2" value={record ? formatPaise(record.cih2Paise) : "—"} size="lg" />
          <Stat
            label="CIH 3 · total cash"
            value={record ? formatPaise(record.cih3Paise) : "—"}
            hint="CIH1 + CIH2"
            tone="amber"
            size="lg"
          />
        </div>
      </Card>

      <section className="mt-8">
        <div className="flex items-baseline justify-between gap-3 border-b border-ink/15 pb-2">
          <h2 className="font-display text-lg">Last saved days</h2>
          <Link
            href="/history"
            className="text-[11px] text-muted underline underline-offset-2"
          >
            All days
          </Link>
        </div>

        {recent.length === 0 ? (
          <p className="py-6 text-sm text-muted">
            Nothing saved yet. The first day will show up here.
          </p>
        ) : (
          <div>
            {recent.map((day) => (
              <RowLink key={day.id} href={`/close/${day.businessDate}`}>
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    {formatShortDate(day.businessDate)}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    Closing {formatPaise(day.closingDrawerPaise)} · CIH3{" "}
                    {formatPaise(day.cih3Paise)}
                  </p>
                </div>
                <p className="shrink-0 text-[17px] tabular-nums">
                  {formatPaise(day.salesPaise)}
                </p>
              </RowLink>
            ))}
          </div>
        )}
      </section>
    </Page>
  );
}
