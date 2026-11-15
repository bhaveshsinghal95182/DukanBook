import type { Metadata } from "next";
import Link from "next/link";

import {
  Card,
  Empty,
  Page,
  PageHeader,
  RowLink,
  SectionTitle,
  Stat,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { listReconciliations } from "@/lib/data/reconciliations";
import { formatShortDate, todayISO } from "@/lib/dates";
import { formatPaise } from "@/lib/money";

export const metadata: Metadata = { title: "Cash" };

export default async function CashPage() {
  await requireSession();

  const today = todayISO();
  const records = await listReconciliations(30);
  const latest = records[0] ?? null;

  return (
    <Page wide>
      <PageHeader
        eyebrow="Drawer and cash in hand"
        title="Cash"
        description="Opening and closing drawer, the day's expenses, and the split into CIH1, CIH2 and the CIH3 total."
        actions={
          <Link href="/close" className={secondaryButtonClass}>
            Close the day
          </Link>
        }
      />

      {!latest ? (
        <div className="mt-8">
          <Empty
            title="Nothing saved yet"
            description="Save the drawer and the two cash-in-hand amounts to see them here."
          >
            <Link href="/close" className={primaryButtonClass}>
              Close today
            </Link>
          </Empty>
        </div>
      ) : (
        <>
          <Card className="mt-6">
            <SectionTitle right={formatShortDate(latest.businessDate)}>
              Latest saved day
            </SectionTitle>
            <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 lg:grid-cols-6">
              <Stat
                label="Closing drawer"
                value={formatPaise(latest.closingDrawerPaise)}
                size="lg"
              />
              <Stat label="CIH 1" value={formatPaise(latest.cih1Paise)} size="lg" />
              <Stat label="CIH 2" value={formatPaise(latest.cih2Paise)} size="lg" />
              <Stat
                label="CIH 3 · total cash"
                value={formatPaise(latest.cih3Paise)}
                hint="CIH1 + CIH2"
                tone="amber"
                size="lg"
              />
              <Stat
                label="Sales"
                value={formatPaise(latest.salesPaise)}
                size="lg"
              />
            </div>
          </Card>

          <Card className="mt-5">
            <SectionTitle right="CIH3 − previous CIH3 + expenses">
              Sales on this day
            </SectionTitle>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Stat
                label={formatShortDate(latest.businessDate)}
                value={formatPaise(latest.salesPaise)}
                size="lg"
                tone="amber"
              />
              <Stat
                label="Expenses"
                value={formatPaise(latest.expensesPaise)}
                hint="Personal and shop together"
                size="lg"
              />
            </div>
          </Card>

          <section className="mt-8">
            <div className="flex items-baseline justify-between gap-3 border-b border-ink/15 pb-1.5">
              <h2 className="text-[12px] font-semibold uppercase tracking-[0.14em] text-muted">
                Recent days
              </h2>
              <span className="text-[11px] text-muted">Sales · newest first</span>
            </div>

            <div>
              {records.map((record) => (
                <RowLink
                  key={record.id}
                  href={`/close/${record.businessDate}`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium">
                      {formatShortDate(record.businessDate)}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted">
                      Closing {formatPaise(record.closingDrawerPaise)} · CIH3{" "}
                      {formatPaise(record.cih3Paise)}
                      {record.businessDate === today ? " · today" : ""}
                    </p>
                  </div>
                  <p className="shrink-0 text-[17px] tabular-nums">
                    {formatPaise(record.salesPaise)}
                  </p>
                </RowLink>
              ))}
            </div>
          </section>
        </>
      )}
    </Page>
  );
}
