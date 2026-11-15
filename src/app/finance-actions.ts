"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { DENOMINATIONS_PAISE } from "@/lib/accounting/constants";
import { requireSession } from "@/lib/auth";
import { isBusinessDate, todayISO } from "@/lib/dates";
import {
  formError,
  formSuccess,
  readDate,
  readPaise,
  readPaiseOrZero,
  readPaymentSource,
  readClientRequestId,
  readQuantity,
  readText,
  type FormState,
} from "@/lib/forms";
import {
  createOtherMovement,
  createTransfer,
  voidManualMovement,
} from "@/lib/data/accounts";
import {
  addDailyExpense,
  voidDailyExpense,
} from "@/lib/data/daily-expenses";
import {
  createCategory,
  createExpense,
  markExpensePaid,
  renameCategory,
  setCategoryActive,
  voidExpense,
} from "@/lib/data/expenses";
import {
  saveDrawerDay,
  saveReconciliation,
  transferSurplusToCih,
} from "@/lib/data/reconciliations";
import { saveStartingCash } from "@/lib/data/settings";
import {
  createVendor,
  createVendorPayment,
  createVendorPurchase,
  findVendorByName,
  updateVendor,
  voidVendorPayment,
  voidVendorPurchase,
} from "@/lib/data/vendors";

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
/* Expenses                                                            */
/* ------------------------------------------------------------------ */

export async function createExpenseAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireSession();

  const amount = readPaise(formData, "amount", "the expense amount");
  if (!amount.ok) return formError(amount.error);
  if (amount.paise === 0) return formError("The amount must be more than zero.");

  const categoryName = readText(formData, "categoryName", 60);
  if (!categoryName) return formError("Pick or type a category.");

  const expenseDate = readDate(formData, "expenseDate");
  if (!expenseDate || !isBusinessDate(expenseDate)) {
    return formError("Pick a valid expense date, today or earlier.");
  }

  const status =
    String(formData.get("status") ?? "paid") === "unpaid" ? "unpaid" : "paid";
  const paidOn = status === "paid" ? readDate(formData, "paidOn") || expenseDate : undefined;
  if (paidOn && !isBusinessDate(paidOn)) {
    return formError("The paid date cannot be in the future.");
  }

  const result = await createExpense({
    expenseDate,
    categoryName,
    amountPaise: amount.paise,
    description: readText(formData, "description", 500),
    paymentSource: readPaymentSource(formData),
    status,
    paidOn,
    clientRequestId: readClientRequestId(formData),
  });

  if (!result.ok) return formError(result.error);
  refreshAll();
  redirect("/expenses");
}

export async function markExpensePaidAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireSession();
  const id = readText(formData, "id", 64);
  const paidOn = readDate(formData, "paidOn") || todayISO();
  if (!id) return formError("That expense is missing.");
  if (!isBusinessDate(paidOn)) return formError("Pick a valid paid date.");

  const result = await markExpensePaid(id, paidOn);
  refreshAll();
  return toFormState(result);
}

export async function voidExpenseAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireSession();
  const id = readText(formData, "id", 64);
  const reason = readText(formData, "reason", 500);
  if (!id) return formError("That expense is missing.");
  if (!reason) return formError("Say why this expense is being voided.");

  const result = await voidExpense(id, reason);
  if (!result.ok) return formError(result.error);
  refreshAll();
  redirect("/expenses");
}

/* ------------------------------------------------------------------ */
/* Vendors                                                             */
/* ------------------------------------------------------------------ */

export async function createVendorAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireSession();
  const name = readText(formData, "name", 80);
  if (!name) return formError("Give the vendor a name.");

  const result = await createVendor({
    name,
    phone: readText(formData, "phone", 20),
    notes: readText(formData, "notes", 500),
  });
  refreshAll();
  return toFormState(result);
}

export async function updateVendorAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireSession();
  const id = readText(formData, "id", 64);
  const name = readText(formData, "name", 80);
  if (!id || !name) return formError("Give the vendor a name.");

  const result = await updateVendor(id, {
    name,
    phone: readText(formData, "phone", 20),
    notes: readText(formData, "notes", 500),
  });
  refreshAll();
  return toFormState(result);
}

export async function setVendorActiveAction(formData: FormData): Promise<void> {
  await requireSession();
  const id = readText(formData, "id", 64);
  const active = String(formData.get("active") ?? "") === "true";
  if (!id) return;
  await updateVendor(id, { isActive: active });
  refreshAll();
}

async function vendorIdFromForm(formData: FormData): Promise<string | null> {
  const id = readText(formData, "vendorId", 64);
  if (id) return id;
  const name = readText(formData, "vendorName", 80);
  if (!name) return null;
  const vendor = await findVendorByName(name);
  return vendor?.id ?? null;
}

export async function createPurchaseAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireSession();

  const vendorId = await vendorIdFromForm(formData);
  if (!vendorId) {
    return formError("Pick a vendor from the list, or add the vendor first.");
  }

  const amount = readPaise(formData, "amount", "the purchase amount");
  if (!amount.ok) return formError(amount.error);

  const purchaseDate = readDate(formData, "purchaseDate");
  if (!purchaseDate || !isBusinessDate(purchaseDate)) {
    return formError("Pick a valid purchase date, today or earlier.");
  }

  const categoryName = readText(formData, "categoryName", 60);
  if (!categoryName) return formError("Pick or type a category.");

  const quantityRaw = readText(formData, "quantity", 20);
  const quantity = quantityRaw ? Number(quantityRaw) : undefined;
  if (quantity !== undefined && (!Number.isFinite(quantity) || quantity <= 0)) {
    return formError("Quantity must be a positive number, or left blank.");
  }

  const result = await createVendorPurchase({
    vendorId,
    categoryName,
    purchaseDate,
    amountPaise: amount.paise,
    quantity,
    unit: readText(formData, "unit", 20) || undefined,
    description: readText(formData, "description", 500),
    clientRequestId: readClientRequestId(formData),
  });

  if (!result.ok) return formError(result.error);
  refreshAll();
  return formSuccess("Credit purchase recorded. No cash moved.");
}

export async function createPaymentAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireSession();

  const vendorId = await vendorIdFromForm(formData);
  if (!vendorId) return formError("Pick a vendor from the list.");

  const amount = readPaise(formData, "amount", "the payment amount");
  if (!amount.ok) return formError(amount.error);

  const paymentDate = readDate(formData, "paymentDate");
  if (!paymentDate || !isBusinessDate(paymentDate)) {
    return formError("Pick a valid payment date, today or earlier.");
  }

  const result = await createVendorPayment({
    vendorId,
    paymentDate,
    amountPaise: amount.paise,
    paymentSource: readPaymentSource(formData),
    description: readText(formData, "description", 500),
    purchaseId: readText(formData, "purchaseId", 64) || undefined,
    clientRequestId: readClientRequestId(formData),
  });

  if (!result.ok) return formError(result.error);
  refreshAll();
  return formSuccess("Payment recorded.");
}

export async function voidPurchaseAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireSession();
  const id = readText(formData, "id", 64);
  const reason = readText(formData, "reason", 500);
  if (!id) return formError("That purchase is missing.");
  if (!reason) return formError("Say why this purchase is being voided.");

  const result = await voidVendorPurchase(id, reason);
  refreshAll();
  return toFormState(result);
}

export async function voidPaymentAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireSession();
  const id = readText(formData, "id", 64);
  const reason = readText(formData, "reason", 500);
  if (!id) return formError("That payment is missing.");
  if (!reason) return formError("Say why this payment is being voided.");

  const result = await voidVendorPayment(id, reason);
  refreshAll();
  return toFormState(result);
}

/* ------------------------------------------------------------------ */
/* Cash                                                                */
/* ------------------------------------------------------------------ */

export async function createTransferAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireSession();

  const date = readDate(formData, "date");
  if (!date || !isBusinessDate(date)) {
    return formError("Pick a valid date, today or earlier.");
  }

  const amount = readPaise(formData, "amount", "the transfer amount");
  if (!amount.ok) return formError(amount.error);

  const from = String(formData.get("from") ?? "") === "cih" ? "cih" : "drawer";
  const to = String(formData.get("to") ?? "") === "drawer" ? "drawer" : "cih";

  const result = await createTransfer({
    date,
    from,
    to,
    amountPaise: amount.paise,
    description: readText(formData, "description", 500),
    clientRequestId: readClientRequestId(formData),
  });

  refreshAll();
  return toFormState(result);
}

export async function createOtherMovementAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireSession();

  const date = readDate(formData, "date");
  if (!date || !isBusinessDate(date)) {
    return formError("Pick a valid date, today or earlier.");
  }

  const amount = readPaise(formData, "amount", "the amount");
  if (!amount.ok) return formError(amount.error);

  const accountRaw = String(formData.get("account") ?? "drawer");
  const account =
    accountRaw === "cih" || accountRaw === "upi" ? accountRaw : "drawer";
  const kind =
    String(formData.get("kind") ?? "other_in") === "other_out"
      ? "other_out"
      : "other_in";

  const result = await createOtherMovement({
    date,
    account,
    kind,
    amountPaise: amount.paise,
    description: readText(formData, "description", 500),
    clientRequestId: readClientRequestId(formData),
  });

  refreshAll();
  return toFormState(result);
}

export async function voidMovementAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireSession();
  const id = readText(formData, "id", 64);
  const reason = readText(formData, "reason", 500);
  if (!id) return formError("That entry is missing.");
  if (!reason) return formError("Say why this entry is being voided.");

  const result = await voidManualMovement(id, reason);
  refreshAll();
  return toFormState(result);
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

  const result = await addDailyExpense({
    date,
    amountPaise: amount.paise,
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

/* ------------------------------------------------------------------ */
/* Daily reconciliation                                                */
/* ------------------------------------------------------------------ */

export async function saveReconciliationAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireSession();

  const date = readDate(formData, "date");
  if (!date) return formError("That date is not valid.");

  const upi = readPaise(formData, "upiSales", "the UPI sales");
  if (!upi.ok) return formError(upi.error);

  const targetFloat = readPaise(formData, "targetFloat", "the float to keep");
  if (!targetFloat.ok) return formError(targetFloat.error);

  const denominations = DENOMINATIONS_PAISE.map((denominationPaise) => ({
    denominationPaise,
    quantity: readQuantity(formData, `den_${denominationPaise}`),
  }));

  const finalize = String(formData.get("intent") ?? "") === "finalize";

  // An all-blank sheet means the drawer has not been counted. Zero in a
  // box is a real count; nothing typed is not.
  const hasCounted = DENOMINATIONS_PAISE.some(
    (denominationPaise) =>
      String(formData.get(`den_${denominationPaise}`) ?? "").trim() !== "",
  );
  if (finalize && !hasCounted) {
    return formError("Count the drawer before finalizing the day.");
  }

  const result = await saveReconciliation({
    date,
    denominations,
    upiSalesPaise: upi.paise,
    targetFloatPaise: targetFloat.paise,
    notes: readText(formData, "notes", 1000),
    finalize,
    reopenReason: readText(formData, "reopenReason", 500),
  });

  refreshAll();

  if (!result.ok) return formError(result.error ?? "Could not save the day.");

  if (!finalize) return formSuccess("Draft saved. Nothing is posted yet.");

  if (result.status === "needs_review") {
    return formError(
      "Saved, but this day needs review. Check the cash count and the recorded movements.",
    );
  }

  return formSuccess("Day closed and posted.");
}

export async function transferSurplusAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireSession();

  const date = readDate(formData, "date");
  if (!date) return formError("That date is not valid.");

  const amount = readPaise(formData, "amount", "the surplus amount");
  if (!amount.ok) return formError(amount.error);

  const result = await transferSurplusToCih({
    date,
    amountPaise: amount.paise,
    clientRequestId: readClientRequestId(formData),
    description: readText(formData, "description", 500) || undefined,
  });

  refreshAll();
  return toFormState(result);
}
