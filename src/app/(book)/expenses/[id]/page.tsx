import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import {
  MarkExpensePaidForm,
  VoidExpenseForm,
} from "@/components/expense-actions";
import {
  Badge,
  Card,
  Page,
  PageHeader,
  SectionTitle,
  Stat,
  secondaryButtonClass,
} from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { getExpense } from "@/lib/data/expenses";
import { formatDate, formatTime, todayISO } from "@/lib/dates";
import { formatPaise } from "@/lib/money";

type PageParams = { params: Promise<{ id: string }> };

export const metadata: Metadata = { title: "Expense" };

export default async function ExpenseDetailPage({ params }: PageParams) {
  await requireSession();

  const { id } = await params;
  const expense = await getExpense(id);
  if (!expense) notFound();

  const voided = expense.voidedAt !== null;

  return (
    <Page>
      <PageHeader
        eyebrow={formatDate(expense.expenseDate)}
        title={expense.categoryName}
        description={expense.description || undefined}
        actions={
          <Link href="/expenses" className={secondaryButtonClass}>
            All expenses
          </Link>
        }
      />

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <Badge tone={voided ? "danger" : "neutral"}>
          {voided ? "Voided" : expense.status === "unpaid" ? "Unpaid" : "Paid"}
        </Badge>
        {!voided ? (
          <Badge>
            {expense.paymentSource === "cih" ? "From CIH" : "From drawer"}
          </Badge>
        ) : null}
        <span className="text-[11px] text-muted">
          Entered {formatTime(expense.createdAt)}
        </span>
      </div>

      <Card className="mt-4">
        <Stat
          label="Amount"
          value={formatPaise(expense.amountPaise)}
          size="lg"
        />
        <dl className="mt-4 space-y-2 border-t border-line pt-4 text-[13px]">
          <div className="flex justify-between gap-4">
            <dt className="text-muted">Expense date</dt>
            <dd>{formatDate(expense.expenseDate)}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted">Paid on</dt>
            <dd>{expense.paidOn ? formatDate(expense.paidOn) : "Not paid yet"}</dd>
          </div>
          {expense.voidedAt ? (
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Void reason</dt>
              <dd className="text-right">{expense.voidReason}</dd>
            </div>
          ) : null}
        </dl>
      </Card>

      {!voided && expense.status === "unpaid" ? (
        <div className="mt-5">
          <MarkExpensePaidForm expenseId={expense.id} today={todayISO()} />
        </div>
      ) : null}

      {!voided ? (
        <div className="mt-5">
          <VoidExpenseForm expenseId={expense.id} />
        </div>
      ) : (
        <Card className="mt-5">
          <SectionTitle>Voided</SectionTitle>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            This expense no longer counts. Enter a new one instead of editing it,
            so the correction stays visible in the audit trail.
          </p>
        </Card>
      )}
    </Page>
  );
}
