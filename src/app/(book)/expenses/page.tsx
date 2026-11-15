import type { Metadata } from "next";
import Link from "next/link";

import {
  Badge,
  Card,
  Empty,
  Page,
  PageHeader,
  RowLink,
  SectionTitle,
  Stat,
  primaryButtonClass,
} from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { listExpenses } from "@/lib/data/expenses";
import { formatPaise } from "@/lib/money";
import { formatMonth, formatShortDate, monthKeyOf, startOfMonthISO, todayISO } from "@/lib/dates";

export const metadata: Metadata = { title: "Expenses" };

export default async function ExpensesPage() {
  await requireSession();

  const today = todayISO();
  const month = monthKeyOf(today);
  const expenses = await listExpenses({
    from: startOfMonthISO(today),
    to: today,
    limit: 300,
  });

  const paid = expenses
    .filter((expense) => expense.status === "paid")
    .reduce((sum, expense) => sum + expense.amountPaise, 0);
  const unpaid = expenses
    .filter((expense) => expense.status === "unpaid")
    .reduce((sum, expense) => sum + expense.amountPaise, 0);

  const groups: { date: string; items: typeof expenses }[] = [];
  for (const expense of expenses) {
    const last = groups[groups.length - 1];
    if (last && last.date === expense.expenseDate) last.items.push(expense);
    else groups.push({ date: expense.expenseDate, items: [expense] });
  }

  return (
    <Page>
      <PageHeader
        eyebrow={formatMonth(`${month}-01`)}
        title="Expenses"
        description="Money spent from the drawer or from CIH. Unpaid bills stay on the list without touching cash."
        actions={
          <Link href="/expenses/new" className={primaryButtonClass}>
            New expense
          </Link>
        }
      />

      <Card className="mt-5">
        <SectionTitle right={`${expenses.length} this month`}>
          This month
        </SectionTitle>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <Stat
            label="Paid"
            value={formatPaise(paid)}
            tone="ink"
            size="lg"
          />
          <Stat
            label="Unpaid"
            value={formatPaise(unpaid)}
            tone={unpaid > 0 ? "amber" : "muted"}
            size="lg"
          />
        </div>
      </Card>

      <div className="mt-6">
        {expenses.length === 0 ? (
          <Empty
            title="No expenses this month"
            description="Every purchase, bill and wage paid in cash is recorded here with the account it came from."
          >
            <Link href="/expenses/new" className={primaryButtonClass}>
              Add the first one
            </Link>
          </Empty>
        ) : (
          groups.map((group) => (
            <section key={group.date} className="mt-6 first:mt-0">
              <div className="flex items-baseline justify-between gap-3 border-b border-ink/15 pb-1.5">
                <h2 className="text-[12px] font-semibold uppercase tracking-[0.14em] text-muted">
                  {formatShortDate(group.date)}
                </h2>
                <span className="text-[11px] tabular-nums text-muted">
                  {formatPaise(
                    group.items.reduce((sum, item) => sum + item.amountPaise, 0),
                  )}
                </span>
              </div>

              <div>
                {group.items.map((expense) => (
                  <RowLink key={expense.id} href={`/expenses/${expense.id}`}>
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                        {expense.categoryName}
                        {expense.status === "unpaid" ? (
                          <Badge tone="amber">Unpaid</Badge>
                        ) : expense.paymentSource === "cih" ? (
                          <Badge>CIH</Badge>
                        ) : (
                          <Badge>Drawer</Badge>
                        )}
                      </p>
                      {expense.description ? (
                        <p className="mt-0.5 truncate text-xs text-muted">
                          {expense.description}
                        </p>
                      ) : null}
                    </div>
                    <p className="shrink-0 text-[16px] tabular-nums">
                      {formatPaise(expense.amountPaise)}
                    </p>
                  </RowLink>
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </Page>
  );
}
