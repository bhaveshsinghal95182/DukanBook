"use server";

import { revalidatePath } from "next/cache";

import { requireSession } from "@/lib/auth";
import {
  addDailyExpense,
  voidDailyExpense,
} from "@/lib/data/daily-expenses";
import { saveDrawerDay } from "@/lib/data/days";
import {
  createCategory,
  renameCategory,
  setCategoryActive,
} from "@/lib/data/expenses";
import { saveStartingCash } from "@/lib/data/settings";
import { isBusinessDate } from "@/lib/dates";
import {
  formError,
  formSuccess,
  readDate,
  readPaise,
  readPaiseOrZero,
  readText,
  type FormState,
} from "@/lib/forms";

/** Every page reads live balances, so a write refreshes the whole shell. */
function refreshAll(): void {
  revalidatePath("/", "layout");
}

function toFormState(result: { ok: boolean; error?: string }): FormState {
  return result.ok
    ? formSuccess("Saved.")
    : formError(result.error ?? "Could not save. Try again.");
}

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

export async function saveStartingCashAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireSession();

  const amount = readPaiseOrZero(
    formData,
    "startingCih",
    "the starting cash in hand",
  );
  if (!amount.ok) return formError(amount.error);

  const startingDate = readDate(formData, "startingDate");
  if (!startingDate || !isBusinessDate(startingDate)) {
    return formError("Pick the day the cash in hand belongs to, today or earlier.");
  }

  try {
    await saveStartingCash({
      startingCihPaise: amount.paise,
      startingDate,
    });
  } catch (error) {
    return formError(
      error instanceof Error
        ? error.message
        : "Could not save the starting cash.",
    );
  }

  refreshAll();
  return formSuccess("Starting cash in hand saved.");
}

/* ------------------------------------------------------------------ */
/* Expense categories                                                  */
/* ------------------------------------------------------------------ */

export async function createCategoryAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireSession();
  const name = readText(formData, "name", 60);
  if (!name) return formError("Give the category a name.");

  const result = await createCategory(name);
  refreshAll();
  return toFormState(result);
}

export async function renameCategoryAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireSession();
  const id = readText(formData, "id", 64);
  const name = readText(formData, "name", 60);
  if (!id || !name) return formError("Give the category a name.");

  const result = await renameCategory(id, name);
  refreshAll();
  return toFormState(result);
}

export async function toggleCategoryAction(formData: FormData): Promise<void> {
  await requireSession();
  const id = readText(formData, "id", 64);
  const active = String(formData.get("active") ?? "") === "true";
  if (!id) return;
  await setCategoryActive(id, active);
  refreshAll();
}

/* ------------------------------------------------------------------ */
/* Daily drawer sheet                                                  */
/* ------------------------------------------------------------------ */

export async function saveDrawerDayAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireSession();

  const date = readDate(formData, "date");
  if (!date) return formError("That date is not valid.");

  const closing = readPaise(formData, "closingDrawer", "the closing drawer");
  if (!closing.ok) return formError(closing.error);

  const cih1 = readPaiseOrZero(formData, "cih1", "CIH1");
  if (!cih1.ok) return formError(cih1.error);
  const cih2 = readPaiseOrZero(formData, "cih2", "CIH2");
  if (!cih2.ok) return formError(cih2.error);

  const result = await saveDrawerDay({
    date,
    closingDrawerPaise: closing.paise,
    cih1Paise: cih1.paise,
    cih2Paise: cih2.paise,
    notes: readText(formData, "notes", 1000),
  });

  if (!result.ok) return formError(result.error ?? "Could not save the day.");

  refreshAll();
  return formSuccess("Day saved.");
}

/* ------------------------------------------------------------------ */
/* Expenses on a day sheet                                             */
/* ------------------------------------------------------------------ */

export async function addDailyExpenseAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireSession();

  const date = readDate(formData, "date");
  if (!date) return formError("That date is not valid.");

  const amount = readPaise(formData, "amount", "the expense amount");
  if (!amount.ok) return formError(amount.error);

  const categoryName = readText(formData, "categoryName", 60);
  if (!categoryName) return formError("Pick a category or type a new one.");

  const result = await addDailyExpense({
    date,
    amountPaise: amount.paise,
    categoryName,
    description: readText(formData, "description", 500),
  });

  if (!result.ok) return formError(result.error);

  refreshAll();
  return formSuccess("Expense added.");
}

export async function removeDailyExpenseAction(id: string): Promise<FormState> {
  await requireSession();

  if (!id) return formError("That expense is missing.");

  const result = await voidDailyExpense(id);
  if (!result.ok) return formError(result.error);

  refreshAll();
  return formSuccess("Expense removed.");
}
