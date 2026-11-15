"use client";

import { useActionState } from "react";

import { createExpenseAction } from "@/app/finance-actions";
import { CategoryField } from "@/components/category-field";
import { IdempotencyField } from "@/components/idempotency-field";
import { Segmented } from "@/components/segmented";
import {
  Card,
  Field,
  FormMessage,
  primaryButtonClass,
  inputClass,
  textareaClass,
} from "@/components/ui";
import type { CategoryRow } from "@/lib/data/expenses";
import { IDLE_FORM_STATE } from "@/lib/forms";

export function ExpenseForm({
  categories,
  today,
}: {
  categories: CategoryRow[];
  today: string;
}) {
  const [state, formAction, pending] = useActionState(
    createExpenseAction,
    IDLE_FORM_STATE,
  );

  return (
    <form action={formAction} className="mt-6 space-y-5">
      <IdempotencyField />

      <Card>
        <Field label="Amount" htmlFor="amount">
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-display text-lg text-muted">
              ₹
            </span>
            <input
              id="amount"
              name="amount"
              inputMode="decimal"
              autoFocus
              required
              placeholder="0.00"
              className={`${inputClass} h-14 pl-8 font-display text-2xl tabular-nums`}
            />
          </div>
        </Field>

        <div className="mt-4">
          <CategoryField categories={categories} />
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Expense date" htmlFor="expenseDate">
            <input
              id="expenseDate"
              name="expenseDate"
              type="date"
              defaultValue={today}
              max={today}
              required
              className={inputClass}
            />
          </Field>
          <Field label="Paid from">
            <Segmented
              name="paymentSource"
              defaultValue="drawer"
              options={[
                { value: "drawer", label: "Operating drawer" },
                { value: "cih", label: "CIH" },
              ]}
            />
          </Field>
        </div>

        <div className="mt-4">
          <Field
            label="Payment status"
            hint="An unpaid expense is recorded but does not reduce cash until it is marked paid."
          >
            <Segmented
              name="status"
              defaultValue="paid"
              options={[
                { value: "paid", label: "Paid now" },
                { value: "unpaid", label: "Not paid yet" },
              ]}
            />
          </Field>
        </div>

        <div className="mt-4">
          <Field label="Description (optional)" htmlFor="description">
            <textarea
              id="description"
              name="description"
              maxLength={500}
              placeholder="5 kg ghee for the week"
              className={textareaClass}
            />
          </Field>
        </div>
      </Card>

      <FormMessage state={state} />

      <button type="submit" disabled={pending} className={`${primaryButtonClass} w-full`}>
        {pending ? "Saving…" : "Save expense"}
      </button>
    </form>
  );
}
