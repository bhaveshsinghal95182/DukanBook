import type { Metadata } from "next";
import Link from "next/link";

import { Pagination } from "@/components/pagination";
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
import {
  countDayRecords,
  listDayRecords,
  type DayRecord,
} from "@/lib/data/days";
import { formatMonth, formatShortDate } from "@/lib/dates";
import { formatPaise } from "@/lib/money";
import {
  offsetFor,
  pageCountFor,
  pageFromParam,
  pageHref,
} from "@/lib/pagination";

export const metadata: Metadata = { title: "History" };

const PAGE_SIZE = 40;

type MonthGroup = {
  key: string;
  label: string;
  records: DayRecord[];
};

type PageProps = {
  searchParams: Promise<{ page?: string }>;
};

export default async function HistoryPage({ searchParams }: PageProps) {
  await requireSession();

  const { page: pageParam } = await searchParams;
  const total = await countDayRecords();
  const page = pageFromParam(pageParam, total, PAGE_SIZE);
  const pageCount = pageCountFor(total, PAGE_SIZE);
  const records = await listDayRecords({
    limit: PAGE_SIZE,
    offset: offsetFor(page, PAGE_SIZE),
  });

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

      {total === 0 ? (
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
        <>
          {groups.map((group) => (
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
          ))}

          <Pagination
            page={page}
            pageCount={pageCount}
            totalLabel={`${total} ${total === 1 ? "day" : "days"}`}
            previousHref={page > 1 ? pageHref("/history", page - 1) : null}
            nextHref={page < pageCount ? pageHref("/history", page + 1) : null}
          />
        </>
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
        </div>
      </Card>
    </Page>
  );
}
