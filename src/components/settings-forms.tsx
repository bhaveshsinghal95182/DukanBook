"use client";

import { useActionState } from "react";

import {
  createCategoryAction,
  renameCategoryAction,
  saveStartingCashAction,
  toggleCategoryAction,
} from "@/app/finance-actions";
import {
  Field,
  FormMessage,
  inputClass,
  secondaryButtonClass,
} from "@/components/ui";
import type { CategoryRow } from "@/lib/data/expenses";
import { IDLE_FORM_STATE } from "@/lib/forms";

function rupees(paise: number | null): string {
  return paise === null ? "" : String(paise / 100);
}

export function StartingCashForm({
  startingCihPaise,
  startingDate,
}: {
  startingCihPaise: number | null;
  startingDate: string | null;
}) {
  const [state, formAction, pending] = useActionState(
    saveStartingCashAction,
    IDLE_FORM_STATE,
  );

  return (
    <form action={formAction} className="mt-4 space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Starting cash in hand (₹)"
          htmlFor="startingCih"
          hint="The cash in the shop on the day the book starts. The first day's sales are measured from it."
        >
          <input
            id="startingCih"
            name="startingCih"
            inputMode="decimal"
            defaultValue={rupees(startingCihPaise)}
            placeholder="0.00"
            required
            className={inputClass}
          />
        </Field>
        <Field
          label="On the day"
          htmlFor="startingDate"
          hint="The day the cash count belongs to, a day before the first close."
        >
          <input
            id="startingDate"
            name="startingDate"
            type="date"
            defaultValue={startingDate ?? ""}
            required
            className={inputClass}
          />
        </Field>
      </div>
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className={secondaryButtonClass}
        >
          {pending ? "Saving…" : "Save"}
        </button>
        <FormMessage state={state} />
      </div>
    </form>
  );
}

export function AddCategoryForm() {
  const [state, formAction, pending] = useActionState(
    createCategoryAction,
    IDLE_FORM_STATE,
  );

  return (
    <form action={formAction} className="flex gap-2">
      <input
        name="name"
        required
        maxLength={60}
        placeholder="New category"
        aria-label="New category name"
        className={inputClass}
      />
      <button
        type="submit"
        disabled={pending}
        className={`${secondaryButtonClass} shrink-0`}
      >
        {pending ? "…" : "Add"}
      </button>
      <div className="w-full">
        <FormMessage state={state} />
      </div>
    </form>
  );
}

export function CategoryRowEditor({ category }: { category: CategoryRow }) {
  const [state, formAction, pending] = useActionState(
    renameCategoryAction,
    IDLE_FORM_STATE,
  );

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 py-2 last:border-b-0">
      <form action={formAction} className="flex min-w-0 flex-1 items-center gap-2">
        <input type="hidden" name="id" value={category.id} />
        <input
          name="name"
          defaultValue={category.name}
          maxLength={60}
          aria-label={`Rename ${category.name}`}
          className="h-9 min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 text-sm hover:border-line focus:border-amber focus:bg-surface focus:outline-none"
        />
        <button
          type="submit"
          disabled={pending}
          className="shrink-0 rounded-lg px-2 py-1 text-[11px] text-muted underline underline-offset-2 hover:text-ink"
        >
          {pending ? "Saving…" : "Rename"}
        </button>
      </form>

      <form action={toggleCategoryAction} className="shrink-0">
        <input type="hidden" name="id" value={category.id} />
        <input
          type="hidden"
          name="active"
          value={category.isActive ? "false" : "true"}
        />
        <button
          type="submit"
          className={`rounded-full border px-2 py-0.5 text-[10.5px] font-medium uppercase tracking-[0.08em] ${
            category.isActive
              ? "border-good/25 bg-good/10 text-good"
              : "border-line bg-paper text-muted"
          }`}
        >
          {category.isActive ? "Active" : "Inactive"}
        </button>
      </form>

      {state.status === "error" ? (
        <p className="w-full text-[11px] text-danger">{state.message}</p>
      ) : null}
    </div>
  );
}
