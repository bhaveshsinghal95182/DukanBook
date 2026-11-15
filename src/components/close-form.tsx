"use client";

import { useActionState, useMemo, useState } from "react";

import { saveDrawerDayAction } from "@/app/finance-actions";
import { DayExpenses } from "@/components/day-expenses";
import {
  Card,
  Field,
  FormMessage,
  SectionTitle,
  Stat,
  inputClass,
  primaryButtonClass,
  textareaClass,
} from "@/components/ui";
import {
  calculateDrawerDay,
  calculateSalesPaise,
  type Paise,
} from "@/lib/accounting";
import type { DailyExpenseRow } from "@/lib/data/daily-expenses";
import type { CategoryRow } from "@/lib/data/expenses";
import type { ReconciliationRecord } from "@/lib/data/reconciliations";
import { IDLE_FORM_STATE } from "@/lib/forms";
import { formatPaise, parseRupeeInput } from "@/lib/money";

function rupees(paise: Paise | null | undefined): string {
  return paise === null || paise === undefined ? "" : String(paise / 100);
}

export function CloseForm({
  date,
  record,
  isToday,
  expenses,
  previousCih3Paise,
  categories,
}: {
  date: string;
  record: ReconciliationRecord | null;
  isToday: boolean;
  expenses: DailyExpenseRow[];
  previousCih3Paise: Paise;
  categories: CategoryRow[];
}) {
  const [state, formAction, pending] = useActionState(
    saveDrawerDayAction,
    IDLE_FORM_STATE,
  );

  const [closing, setClosing] = useState(rupees(record?.closingDrawerPaise));
  const [cih1, setCih1] = useState(rupees(record?.cih1Paise));
  const [cih2, setCih2] = useState(rupees(record?.cih2Paise));

  const expensesPaise = expenses.reduce(
    (sum, expense) => sum + expense.amountPaise,
    0,
  );

  const totals = useMemo(() => {
    try {
      return calculateDrawerDay({
        closingDrawerPaise: parseRupeeInput(closing) ?? 0,
        cih1Paise: parseRupeeInput(cih1) ?? 0,
        cih2Paise: parseRupeeInput(cih2) ?? 0,
      });
    } catch {
      return null;
    }
  }, [closing, cih1, cih2]);

  const salesPaise = useMemo(() => {
    if (!totals) return null;
    try {
      return calculateSalesPaise({
        todayCih3Paise: totals.cih3Paise,
        previousCih3Paise,
        expensesPaise,
      });
    } catch {
      return null;
    }
  }, [totals, previousCih3Paise, expensesPaise]);

  return (
    <form action={formAction} className="mt-6 space-y-5">
      <input type="hidden" name="date" value={date} />

      <Card>
        <SectionTitle right={isToday ? "Today" : "End of the day"}>
          Drawer
        </SectionTitle>
        <div className="mt-4 max-w-xs">
          <Field
            label="Closing drawer (₹)"
            htmlFor="closingDrawer"
            hint="Count the notes and coins in the drawer. What stays there carries over by itself — ghost cash plus the small notes — so there is no opening figure to enter."
          >
            <input
              id="closingDrawer"
              name="closingDrawer"
              inputMode="decimal"
              value={closing}
              onChange={(event) => setClosing(event.target.value)}
              placeholder="0.00"
              required
              className={inputClass}
            />
          </Field>
        </div>
      </Card>

      <DayExpenses expenses={expenses} categories={categories} />

      <Card>
        <SectionTitle right="CIH3 = CIH1 + CIH2">Cash in hand</SectionTitle>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Field
            label="CIH 1 (₹)"
            htmlFor="cih1"
            hint="₹500 multiples saved from sales."
          >
            <input
              id="cih1"
              name="cih1"
              inputMode="decimal"
              value={cih1}
              onChange={(event) => setCih1(event.target.value)}
              placeholder="0.00"
              className={inputClass}
            />
          </Field>
          <Field
            label="CIH 2 (₹)"
            htmlFor="cih2"
            hint="Smaller notes taken out of the drawer."
          >
            <input
              id="cih2"
              name="cih2"
              inputMode="decimal"
              value={cih2}
              onChange={(event) => setCih2(event.target.value)}
              placeholder="0.00"
              className={inputClass}
            />
          </Field>
          <Field label="CIH 3 (₹)" htmlFor="cih3">
            <input
              id="cih3"
              aria-readonly
              readOnly
              tabIndex={-1}
              value={totals ? formatPaise(totals.cih3Paise) : "—"}
              className={`${inputClass} cursor-default bg-ink/5 text-muted`}
            />
          </Field>
        </div>

        {salesPaise !== null ? (
          <div className="mt-4 border-t border-line pt-4">
            <Stat
              label="Sales today"
              value={formatPaise(salesPaise)}
              tone={salesPaise < 0 ? "danger" : "amber"}
              hint="CIH3 − previous CIH3 + expenses"
            />
          </div>
        ) : null}

        <div className="mt-5 space-y-4 border-t border-line pt-4">
          <Field label="Notes (optional)" htmlFor="notes">
            <textarea
              id="notes"
              name="notes"
              defaultValue={record?.notes ?? ""}
              maxLength={1000}
              placeholder="Anything worth remembering about this day."
              className={textareaClass}
            />
          </Field>

          <FormMessage state={state} />

          <button
            type="submit"
            disabled={pending}
            className={`${primaryButtonClass} w-full sm:w-auto`}
          >
            {pending ? "Saving…" : record ? "Update this day" : "Save this day"}
          </button>
        </div>
      </Card>
    </form>
  );
}
