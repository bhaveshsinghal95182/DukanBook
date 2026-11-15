"use client";

import { useActionState } from "react";

import {
  createPaymentAction,
  createPurchaseAction,
  createVendorAction,
  updateVendorAction,
  voidPaymentAction,
  voidPurchaseAction,
} from "@/app/finance-actions";
import { CategoryField } from "@/components/category-field";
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
  textareaClass,
} from "@/components/ui";
import type { CategoryRow } from "@/lib/data/expenses";
import type { VendorRow } from "@/lib/data/vendors";
import type { OpenPurchase, Paise } from "@/lib/accounting";
import { formatPaise } from "@/lib/money";
import { IDLE_FORM_STATE } from "@/lib/forms";

export function AddVendorForm() {
  const [state, formAction, pending] = useActionState(
    createVendorAction,
    IDLE_FORM_STATE,
  );

  return (
    <form action={formAction} className="space-y-3">
      <Field label="Vendor name" htmlFor="vendorName">
        <input
          id="vendorName"
          name="name"
          required
          maxLength={80}
          placeholder="Sameer"
          className={inputClass}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Phone (optional)" htmlFor="vendorPhone">
          <input
            id="vendorPhone"
            name="phone"
            inputMode="tel"
            maxLength={20}
            className={inputClass}
          />
        </Field>
        <Field label="Note (optional)" htmlFor="vendorNotes">
          <input
            id="vendorNotes"
            name="notes"
            maxLength={500}
            placeholder="Kiryana supplier"
            className={inputClass}
          />
        </Field>
      </div>
      <FormMessage state={state} />
      <button
        type="submit"
        disabled={pending}
        className={`${primaryButtonClass} w-full`}
      >
        {pending ? "Saving…" : "Add vendor"}
      </button>
    </form>
  );
}

export function UpdateVendorForm({ vendor }: { vendor: VendorRow }) {
  const [state, formAction, pending] = useActionState(
    updateVendorAction,
    IDLE_FORM_STATE,
  );

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="id" value={vendor.id} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" htmlFor="editVendorName">
          <input
            id="editVendorName"
            name="name"
            defaultValue={vendor.name}
            required
            maxLength={80}
            className={inputClass}
          />
        </Field>
        <Field label="Phone" htmlFor="editVendorPhone">
          <input
            id="editVendorPhone"
            name="phone"
            defaultValue={vendor.phone ?? ""}
            maxLength={20}
            className={inputClass}
          />
        </Field>
      </div>
      <Field label="Note" htmlFor="editVendorNotes">
        <input
          id="editVendorNotes"
          name="notes"
          defaultValue={vendor.notes}
          maxLength={500}
          className={inputClass}
        />
      </Field>
      <FormMessage state={state} />
      <button
        type="submit"
        disabled={pending}
        className={primaryButtonClass}
      >
        {pending ? "Saving…" : "Save changes"}
      </button>
    </form>
  );
}

export function VendorPurchaseForm({
  vendorId,
  categories,
  today,
}: {
  vendorId: string;
  categories: CategoryRow[];
  today: string;
}) {
  const [state, formAction, pending] = useActionState(
    createPurchaseAction,
    IDLE_FORM_STATE,
  );

  return (
    <Card>
      <SectionTitle right="No cash moves">Credit purchase</SectionTitle>
      <p className="mt-2 text-[13px] leading-relaxed text-muted">
        Material received now, paid later. It raises what you owe and leaves the
        drawer and CIH untouched.
      </p>
      <form action={formAction} className="mt-4 space-y-3">
        <input type="hidden" name="vendorId" value={vendorId} />
        <IdempotencyField />

        <Field label="Amount" htmlFor="purchaseAmount">
          <input
            id="purchaseAmount"
            name="amount"
            inputMode="decimal"
            required
            placeholder="0.00"
            className={`${inputClass} h-12 text-lg tabular-nums`}
          />
        </Field>

        <CategoryField
          categories={categories}
          id="purchaseCategory"
          listId="purchase-categories"
          label="What was received"
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Purchase date" htmlFor="purchaseDate">
            <input
              id="purchaseDate"
              name="purchaseDate"
              type="date"
              defaultValue={today}
              max={today}
              required
              className={inputClass}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Quantity" htmlFor="quantity">
              <input
                id="quantity"
                name="quantity"
                inputMode="decimal"
                placeholder="optional"
                className={inputClass}
              />
            </Field>
            <Field label="Unit" htmlFor="unit">
              <input
                id="unit"
                name="unit"
                placeholder="kg"
                maxLength={20}
                className={inputClass}
              />
            </Field>
          </div>
        </div>

        <Field label="Note (optional)" htmlFor="purchaseDescription">
          <input
            id="purchaseDescription"
            name="description"
            maxLength={500}
            placeholder="10 bags of sugar"
            className={inputClass}
          />
        </Field>

        <FormMessage state={state} />
        <button
          type="submit"
          disabled={pending}
          className={`${primaryButtonClass} w-full`}
        >
          {pending ? "Saving…" : "Record credit purchase"}
        </button>
      </form>
    </Card>
  );
}

export function VendorPaymentForm({
  vendorId,
  outstandingPaise,
  purchases,
  today,
}: {
  vendorId: string;
  outstandingPaise: Paise;
  purchases: OpenPurchase[];
  today: string;
}) {
  const [state, formAction, pending] = useActionState(
    createPaymentAction,
    IDLE_FORM_STATE,
  );

  if (outstandingPaise <= 0) {
    return (
      <Card>
        <SectionTitle>Pay vendor</SectionTitle>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Nothing is outstanding to this vendor.
        </p>
      </Card>
    );
  }

  return (
    <Card>
      <SectionTitle right={formatPaise(outstandingPaise)}>
        Pay vendor
      </SectionTitle>
      <p className="mt-2 text-[13px] leading-relaxed text-muted">
        A payment reduces what you owe and takes cash from the account you pick.
        Partial payments are fine.
      </p>
      <form action={formAction} className="mt-4 space-y-3">
        <input type="hidden" name="vendorId" value={vendorId} />
        <IdempotencyField />

        <Field
          label="Amount"
          htmlFor="paymentAmount"
          hint={`Outstanding ${formatPaise(outstandingPaise)}`}
        >
          <input
            id="paymentAmount"
            name="amount"
            inputMode="decimal"
            required
            placeholder="0.00"
            className={`${inputClass} h-12 text-lg tabular-nums`}
          />
        </Field>

        <Field label="Paid from">
          <Segmented
            name="paymentSource"
            defaultValue="cih"
            options={[
              { value: "drawer", label: "Operating drawer" },
              { value: "cih", label: "CIH" },
            ]}
          />
        </Field>

        <Field label="Payment date" htmlFor="paymentDate">
          <input
            id="paymentDate"
            name="paymentDate"
            type="date"
            defaultValue={today}
            max={today}
            required
            className={inputClass}
          />
        </Field>

        <Field
          label="Against which purchase"
          htmlFor="purchaseId"
          hint="Oldest first spreads the payment over the open purchases."
        >
          <select id="purchaseId" name="purchaseId" className={inputClass} defaultValue="">
            <option value="">Oldest first</option>
            {purchases.map((purchase) => (
              <option key={purchase.id} value={purchase.id}>
                {purchase.purchaseDate} · {formatPaise(purchase.remainingPaise)} left
              </option>
            ))}
          </select>
        </Field>

        <Field label="Note (optional)" htmlFor="paymentDescription">
          <input
            id="paymentDescription"
            name="description"
            maxLength={500}
            placeholder="Part payment"
            className={inputClass}
          />
        </Field>

        <FormMessage state={state} />
        <button
          type="submit"
          disabled={pending}
          className={`${primaryButtonClass} w-full`}
        >
          {pending ? "Saving…" : "Record payment"}
        </button>
      </form>
    </Card>
  );
}

export function VoidVendorEntryForm({
  kind,
  id,
}: {
  kind: "purchase" | "payment";
  id: string;
}) {
  const action = kind === "purchase" ? voidPurchaseAction : voidPaymentAction;
  const [state, formAction, pending] = useActionState(action, IDLE_FORM_STATE);

  return (
    <form action={formAction} className="mt-2 space-y-2">
      <input type="hidden" name="id" value={id} />
      <textarea
        name="reason"
        required
        maxLength={500}
        placeholder="Why is this being voided?"
        className={textareaClass}
      />
      <FormMessage state={state} />
      <ConfirmSubmit
        question={
          kind === "purchase"
            ? "Void this credit purchase? It is removed from what you owe."
            : "Void this payment? The cash goes back to the account it came from."
        }
      >
        {pending ? "Voiding…" : "Void"}
      </ConfirmSubmit>
    </form>
  );
}
