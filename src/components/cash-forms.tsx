"use client";

import { useActionState } from "react";

import {
  createOtherMovementAction,
  createTransferAction,
  voidMovementAction,
} from "@/app/finance-actions";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { IdempotencyField } from "@/components/idempotency-field";
import { Segmented } from "@/components/segmented";
import {
  Card,
  Field,
  FormMessage,
  SectionTitle,
  inputClass,
  primaryButtonClass,
} from "@/components/ui";
import { IDLE_FORM_STATE } from "@/lib/forms";

export function TransferForm({ today }: { today: string }) {
  const [state, formAction, pending] = useActionState(
    createTransferAction,
    IDLE_FORM_STATE,
  );

  return (
    <Card>
      <SectionTitle right="Drawer ⇄ CIH">Move cash</SectionTitle>
      <p className="mt-2 text-[13px] leading-relaxed text-muted">
        A transfer is not revenue and not an expense. Total physical cash stays
        the same.
      </p>
      <form action={formAction} className="mt-4 space-y-3">
        <IdempotencyField />

        <Field label="Amount" htmlFor="transferAmount">
          <input
            id="transferAmount"
            name="amount"
            inputMode="decimal"
            required
            placeholder="0.00"
            className={`${inputClass} h-12 text-lg tabular-nums`}
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="From">
            <Segmented
              name="from"
              defaultValue="drawer"
              options={[
                { value: "drawer", label: "Drawer" },
                { value: "cih", label: "CIH" },
              ]}
            />
          </Field>
          <Field label="To">
            <Segmented
              name="to"
              defaultValue="cih"
              options={[
                { value: "drawer", label: "Drawer" },
                { value: "cih", label: "CIH" },
              ]}
            />
          </Field>
        </div>

        <Field label="Date" htmlFor="transferDate">
          <input
            id="transferDate"
            name="date"
            type="date"
            defaultValue={today}
            max={today}
            required
            className={inputClass}
          />
        </Field>

        <Field label="Note (optional)" htmlFor="transferDescription">
          <input
            id="transferDescription"
            name="description"
            maxLength={500}
            placeholder="Extra cash to CIH"
            className={inputClass}
          />
        </Field>

        <FormMessage state={state} />
        <button
          type="submit"
          disabled={pending}
          className={`${primaryButtonClass} w-full`}
        >
          {pending ? "Moving…" : "Move cash"}
        </button>
      </form>
    </Card>
  );
}

export function OtherMovementForm({ today }: { today: string }) {
  const [state, formAction, pending] = useActionState(
    createOtherMovementAction,
    IDLE_FORM_STATE,
  );

  return (
    <Card>
      <SectionTitle right="Needs a description">
        Other cash in / out
      </SectionTitle>
      <p className="mt-2 text-[13px] leading-relaxed text-muted">
        Owner money added, cash taken for a personal use, a bank withdrawal. Say
        what it was, because it is neither a sale nor an expense.
      </p>
      <form action={formAction} className="mt-4 space-y-3">
        <IdempotencyField />

        <Field label="Amount" htmlFor="otherAmount">
          <input
            id="otherAmount"
            name="amount"
            inputMode="decimal"
            required
            placeholder="0.00"
            className={`${inputClass} h-12 text-lg tabular-nums`}
          />
        </Field>

        <Field label="Direction">
          <Segmented
            name="kind"
            defaultValue="other_in"
            options={[
              { value: "other_in", label: "Cash in" },
              { value: "other_out", label: "Cash out" },
            ]}
          />
        </Field>

        <Field label="Account" htmlFor="otherAccount">
          <select id="otherAccount" name="account" className={inputClass} defaultValue="drawer">
            <option value="drawer">Operating drawer</option>
            <option value="cih">CIH</option>
            <option value="upi">Bank / UPI</option>
          </select>
        </Field>

        <Field label="Date" htmlFor="otherDate">
          <input
            id="otherDate"
            name="date"
            type="date"
            defaultValue={today}
            max={today}
            required
            className={inputClass}
          />
        </Field>

        <Field label="What was it" htmlFor="otherDescription">
          <input
            id="otherDescription"
            name="description"
            required
            maxLength={500}
            placeholder="Owner added cash"
            className={inputClass}
          />
        </Field>

        <FormMessage state={state} />
        <button
          type="submit"
          disabled={pending}
          className={`${primaryButtonClass} w-full`}
        >
          {pending ? "Saving…" : "Record movement"}
        </button>
      </form>
    </Card>
  );
}

export function VoidMovementForm({ id }: { id: string }) {
  const [state, formAction, pending] = useActionState(
    voidMovementAction,
    IDLE_FORM_STATE,
  );

  return (
    <form action={formAction} className="mt-2 space-y-2">
      <input type="hidden" name="id" value={id} />
      <input
        name="reason"
        required
        maxLength={500}
        placeholder="Why is this being voided?"
        className={inputClass}
      />
      <FormMessage state={state} />
      <ConfirmSubmit question="Void this entry? The opposite movement is written to the ledger.">
        {pending ? "Voiding…" : "Void"}
      </ConfirmSubmit>
    </form>
  );
}
