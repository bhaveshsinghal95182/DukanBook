"use client";

import { useActionState } from "react";

import { markExpensePaidAction, voidExpenseAction } from "@/app/finance-actions";
import { ConfirmSubmit } from "@/components/confirm-submit";
import {
  Card,
  Field,
  FormMessage,
  SectionTitle,
  inputClass,
  primaryButtonClass,
} from "@/components/ui";
import { IDLE_FORM_STATE } from "@/lib/forms";

export function MarkExpensePaidForm({
  expenseId,
  today,
}: {
  expenseId: string;
  today: string;
}) {
  const [state, formAction, pending] = useActionState(
    markExpensePaidAction,
    IDLE_FORM_STATE,
  );

  return (
    <Card>
      <SectionTitle right="Cash leaves on this date">Mark as paid</SectionTitle>
      <form action={formAction} className="mt-4 space-y-3">
        <input type="hidden" name="id" value={expenseId} />
        <Field label="Paid on" htmlFor="paidOn">
          <input
            id="paidOn"
            name="paidOn"
            type="date"
            defaultValue={today}
            max={today}
            className={inputClass}
          />
        </Field>
        <FormMessage state={state} />
        <button
          type="submit"
          disabled={pending}
          className={`${primaryButtonClass} w-full`}
        >
          {pending ? "Saving…" : "Mark paid"}
        </button>
      </form>
    </Card>
  );
}

export function VoidExpenseForm({ expenseId }: { expenseId: string }) {
  const [state, formAction, pending] = useActionState(
    voidExpenseAction,
    IDLE_FORM_STATE,
  );

  return (
    <Card>
      <SectionTitle right="Kept in the audit trail">Void this expense</SectionTitle>
      <p className="mt-2 text-[13px] leading-relaxed text-muted">
        Voiding takes the expense out of the reports. If it was paid, the cash
        goes back into the account it came from, dated the original payment day.
        The entry itself is never deleted.
      </p>
      <form action={formAction} className="mt-4 space-y-3">
        <input type="hidden" name="id" value={expenseId} />
        <Field label="Reason" htmlFor="voidReason">
          <input
            id="voidReason"
            name="reason"
            required
            maxLength={500}
            placeholder="Entered twice by mistake"
            className={inputClass}
          />
        </Field>
        <FormMessage state={state} />
        <ConfirmSubmit
          question="Void this expense? The cash effect is reversed in the ledger."
          className="inline-flex h-10 w-full items-center justify-center rounded-xl border border-danger/30 bg-danger/5 px-4 text-sm font-medium text-danger transition-colors hover:bg-danger/10 disabled:opacity-60"
        >
          {pending ? "Voiding…" : "Void expense"}
        </ConfirmSubmit>
      </form>
    </Card>
  );
}
