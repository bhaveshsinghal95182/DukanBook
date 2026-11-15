import type { Metadata } from "next";
import Link from "next/link";

import {
  Card,
  Empty,
  Page,
  PageHeader,
  RowLink,
  SectionTitle,
  secondaryButtonClass,
} from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { listReconciliations } from "@/lib/data/reconciliations";
import { formatMonth, formatShortDate } from "@/lib/dates";
import { formatPaise } from "@/lib/money";

export const metadata: Metadata = { title: "History" };

type MonthGroup = {
  key: string;
  label: string;
  records: Awaited<ReturnType<typeof listReconciliations>>;
};

export default async function HistoryPage() {
  await requireSession();

  const records = await listReconciliations(400);

  const groups: MonthGroup[] = [];
  for (const record of records) {
    const key = record.businessDate.slice(0, 7);
    let group = groups[groups.length - 1];
    if (!group || group.key !== key) {
      group = {
        key,
        label: formatMonth(`${key}-01`),
        records: [],
      };
      groups.push(group);
    }
    group.records.push(record);
  }

  return (
    <Page>
      <PageHeader
        eyebrow="Every close"
        title="History"
        description="One row per business day: the drawer, the day's sales and the cash in hand."
        actions={
          <Link href="/reports" className={secondaryButtonClass}>
            Monthly report
          </Link>
        }
      />

      {records.length === 0 ? (
        <div className="mt-8">
          <Empty
            title="No days saved yet"
            description="Save the drawer at the end of the day and it lands here."
          >
            <Link href="/close" className={secondaryButtonClass}>
              Close today
            </Link>
          </Empty>
        </div>
      ) : (
        groups.map((group) => (
          <section key={group.key} className="mt-8">
            <div className="border-b border-ink/15 pb-2">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-display text-lg">{group.label}</h2>
                <span className="text-[11px] tabular-nums text-muted">
                  {group.records.length}{" "}
                  {group.records.length === 1 ? "day" : "days"}
                </span>
              </div>
            </div>

            <div className="flex justify-between px-2 pb-1 pt-2 text-[10px] uppercase tracking-[0.12em] text-muted/60">
              <span>Day</span>
              <span>Sales</span>
            </div>

            <div>
              {group.records.map((record) => (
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
                    </p>
                  </div>
                  <p className="shrink-0 text-[17px] tabular-nums">
                    {formatPaise(record.salesPaise)}
                  </p>
                </RowLink>
              ))}
            </div>
          </section>
        ))
      )}

      <Card className="mt-8">
        <SectionTitle>Export</SectionTitle>
        <div className="mt-3 flex flex-wrap gap-3">
          <a href="/api/export" className={secondaryButtonClass}>
            Days CSV
          </a>
          <a href="/api/export?type=expenses" className={secondaryButtonClass}>
            Expenses CSV
          </a>
          <a href="/api/export?type=ledger" className={secondaryButtonClass}>
            Ledger CSV
          </a>
        </div>
      </Card>
    </Page>
  );
}
