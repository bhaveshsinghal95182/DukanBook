"use client";

import { useActionState, useState, useTransition } from "react";

import {
  addDailyExpenseAction,
  removeDailyExpenseAction,
} from "@/app/finance-actions";
import {
  Card,
  Field,
  FormMessage,
  SectionTitle,
  inputClass,
  primaryButtonClass,
} from "@/components/ui";
import type { DailyExpenseRow } from "@/lib/data/daily-expenses";
import { IDLE_FORM_STATE, type FormState } from "@/lib/forms";
import { formatPaise } from "@/lib/money";

/**
 * The expenses block of a day sheet. It renders its inputs and buttons
 * inside the day form owned by `CloseForm`, so the date comes from that
 * form's hidden field and adding or removing an expense posts on its own
 * without saving the drawer.
 */
export function DayExpenses({ expenses }: { expenses: DailyExpenseRow[] }) {
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");

  const [state, addAction, addPending] = useActionState(
    async (previous: FormState, formData: FormData) => {
      const result = await addDailyExpenseAction(previous, formData);
      if (result.status === "success") {
        setAmount("");
        setDescription("");
      }
      return result;
    },
    IDLE_FORM_STATE,
  );

  const [removeState, setRemoveState] = useState<FormState>(IDLE_FORM_STATE);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function remove(id: string) {
    setRemovingId(id);
    startTransition(async () => {
      const result = await removeDailyExpenseAction(id);
      setRemoveState(result);
      setRemovingId(null);
    });
  }

  const total = expenses.reduce((sum, expense) => sum + expense.amountPaise, 0);

  return (
    <Card>
      <SectionTitle right={formatPaise(total)}>Expenses</SectionTitle>
      <p className="mt-2 text-[13px] leading-relaxed text-muted">
        What was spent on this day. Each entry is saved as soon as you add it.
      </p>

      {expenses.length === 0 ? (
        <p className="mt-3 text-sm text-muted">
          No expenses entered for this day.
        </p>
      ) : (
        <div className="mt-3">
          {expenses.map((expense) => (
            <div
              key={expense.id}
              className="flex items-baseline justify-between gap-3 border-b border-line/60 py-2 last:border-b-0"
            >
              <p className="min-w-0 truncate text-sm">
                {expense.description || "Expense"}
              </p>
              <div className="flex shrink-0 items-baseline gap-3">
                <span className="tabular-nums">
                  {formatPaise(expense.amountPaise)}
                </span>
                <button
                  type="button"
                  onClick={() => remove(expense.id)}
                  disabled={removingId === expense.id}
                  aria-label={`Remove ${expense.description || "expense"}`}
                  className="text-[11px] text-muted underline underline-offset-2 hover:text-ink disabled:opacity-50"
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
          <div className="flex items-baseline justify-between gap-3 border-t border-line pt-3 text-sm">
            <span className="text-muted">Total expenses</span>
            <span className="font-display text-lg tabular-nums">
              {formatPaise(total)}
            </span>
          </div>
        </div>
      )}

      <div className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-[10rem_1fr_auto] sm:items-end">
        <Field label="Amount (₹)" htmlFor="expenseAmount">
          <input
            id="expenseAmount"
            name="amount"
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="0.00"
            className={inputClass}
          />
        </Field>
        <Field label="What for" htmlFor="expenseDescription">
          <input
            id="expenseDescription"
            name="description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={500}
            placeholder="Milk, electricity, labour…"
            className={inputClass}
          />
        </Field>
        <button
          type="submit"
          formAction={addAction}
          formNoValidate
          disabled={addPending}
          className={`${primaryButtonClass} w-full sm:w-auto`}
        >
          {addPending ? "Adding…" : "Add expense"}
        </button>
      </div>

      <div className="mt-3">
        <FormMessage state={state} />
        {removeState.status === "error" && removeState.message ? (
          <p className="text-[13px] text-danger">{removeState.message}</p>
        ) : null}
      </div>
    </Card>
  );
}
