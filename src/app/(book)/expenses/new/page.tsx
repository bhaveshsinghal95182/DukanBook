import type { Metadata } from "next";

import { ExpenseForm } from "@/components/expense-form";
import { Page, PageHeader } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { listCategories } from "@/lib/data/expenses";
import { todayISO } from "@/lib/dates";

export const metadata: Metadata = { title: "New expense" };

export default async function NewExpensePage() {
  await requireSession();
  const categories = await listCategories();

  return (
    <Page>
      <PageHeader
        eyebrow="Money out"
        title="New expense"
        description="Pick the account the cash left from. A new category name is saved for next time."
      />
      <ExpenseForm categories={categories} today={todayISO()} />
    </Page>
  );
}
