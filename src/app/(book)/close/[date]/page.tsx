import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CloseForm } from "@/components/close-form";
import { Page, PageHeader, secondaryButtonClass } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { listDailyExpenses } from "@/lib/data/daily-expenses";
import { listCategories } from "@/lib/data/expenses";
import {
  getPreviousCih3Paise,
  getReconciliation,
} from "@/lib/data/reconciliations";
import {
  addDaysISO,
  formatDate,
  formatDayNumber,
  isISODate,
  todayISO,
} from "@/lib/dates";

type PageParams = { params: Promise<{ date: string }> };

export async function generateMetadata({
  params,
}: PageParams): Promise<Metadata> {
  const { date } = await params;
  return { title: isISODate(date) ? `Close ${formatDayNumber(date)}` : "Close" };
}

export default async function CloseDayPage({ params }: PageParams) {
  await requireSession();

  const { date } = await params;
  if (!isISODate(date)) notFound();

  const today = todayISO();
  if (date > today) notFound();

  const [record, expenses, previousCih3Paise, categories] = await Promise.all([
    getReconciliation(date),
    listDailyExpenses(date),
    getPreviousCih3Paise(date),
    listCategories(),
  ]);

  const previous = addDaysISO(date, -1);
  const next = addDaysISO(date, 1);
  const isToday = date === today;

  return (
    <Page>
      <PageHeader
        eyebrow={isToday ? "Today" : "Past day"}
        title={`Close ${formatDate(date)}`}
        description="Opening and closing drawer, the day's expenses, and CIH1 + CIH2 into the CIH3 total."
        actions={
          <>
            <Link
              href={`/close/${previous}`}
              prefetch={false}
              className={secondaryButtonClass}
            >
              ← Previous
            </Link>
            {!isToday ? (
              <Link
                href={`/close/${next}`}
                prefetch={false}
                className={secondaryButtonClass}
              >
                Next →
              </Link>
            ) : null}
            {!isToday ? (
              <Link href="/close" className={secondaryButtonClass}>
                Today
              </Link>
            ) : null}
          </>
        }
      />

      <CloseForm
        date={date}
        record={record}
        isToday={isToday}
        expenses={expenses}
        previousCih3Paise={previousCih3Paise}
        categories={categories}
      />
    </Page>
  );
}
