import type { PoolClient } from "pg";

import { assertNonNegative, type Paise, type PaymentSource } from "@/lib/accounting";
import { FinancialDataError, query, transaction } from "@/lib/db";
import { dbToPaise, paiseToDb } from "@/lib/money";
import { isISODate } from "@/lib/dates";

import { insertMovement } from "./accounts";
import { writeAudit } from "./audit";
import { flagReconciliationsFrom } from "./review";

export type MutationResult = { ok: true; id?: string } | { ok: false; error: string };

export interface CategoryRow {
  id: string;
  name: string;
  isActive: boolean;
}

export async function listCategories(
  includeInactive = false,
): Promise<CategoryRow[]> {
  const rows = await query<{ id: string; name: string; is_active: boolean }>(
    `select id, name, is_active
     from expense_categories
     ${includeInactive ? "" : "where is_active"}
     order by name`,
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    isActive: row.is_active,
  }));
}

export async function getCategory(id: string): Promise<CategoryRow | null> {
  const rows = await query<{ id: string; name: string; is_active: boolean }>(
    `select id, name, is_active from expense_categories where id = $1`,
    [id],
  );
  return rows[0]
    ? { id: rows[0].id, name: rows[0].name, isActive: rows[0].is_active }
    : null;
}

/**
 * Finds a category by name (case-insensitive) or creates it.
 * Runs inside the caller's transaction so an expense and its new
 * category commit together.
 */
export async function resolveCategory(
  client: PoolClient,
  name: string,
): Promise<{ id: string; name: string; created: boolean }> {
  const trimmed = name.trim().slice(0, 60);
  if (!trimmed) {
    throw new FinancialDataError("Pick or type a category for the expense.");
  }

  const existing = await client.query<{ id: string; name: string }>(
    `select id, name from expense_categories where lower(name) = lower($1)`,
    [trimmed],
  );
  if (existing.rows[0]) {
    return {
      id: existing.rows[0].id,
      name: existing.rows[0].name,
      created: false,
    };
  }

  const created = await client.query<{ id: string; name: string }>(
    `insert into expense_categories (name) values ($1) returning id, name`,
    [trimmed],
  );
  return {
    id: created.rows[0].id,
    name: created.rows[0].name,
    created: true,
  };
}

export async function createCategory(name: string): Promise<MutationResult> {
  const trimmed = name.trim();
  if (!trimmed) {
    return { ok: false, error: "The category needs a name." };
  }

  try {
    return await transaction(async (client: PoolClient) => {
      const category = await resolveCategory(client, trimmed);
      if (category.created) {
        await writeAudit(client, {
          entityType: "expense_category",
          entityId: category.id,
          action: "create",
          after: { name: category.name },
        });
        return { ok: true as const, id: category.id };
      }
      return { ok: false as const, error: "That category already exists." };
    });
  } catch (error) {
    return describeMutationError(error, "createCategory");
  }
}

export async function renameCategory(
  id: string,
  name: string,
): Promise<MutationResult> {
  const trimmed = name.trim();
  if (!trimmed) {
    return { ok: false, error: "The category needs a name." };
  }

  try {
    return await transaction(async (client: PoolClient) => {
      const before = await client.query<{ id: string; name: string }>(
        `select id, name from expense_categories where id = $1`,
        [id],
      );
      if (!before.rows[0]) {
        return { ok: false as const, error: "That category no longer exists." };
      }
      const clash = await client.query(
        `select 1 from expense_categories where lower(name) = lower($1) and id <> $2`,
        [trimmed, id],
      );
      if (clash.rows.length > 0) {
        return { ok: false as const, error: "Another category has that name." };
      }
      await client.query(
        `update expense_categories set name = $1, updated_at = now() where id = $2`,
        [trimmed.slice(0, 60), id],
      );
      await writeAudit(client, {
        entityType: "expense_category",
        entityId: id,
        action: "rename",
        before: { name: before.rows[0].name },
        after: { name: trimmed.slice(0, 60) },
      });
      return { ok: true as const };
    });
  } catch (error) {
    return describeMutationError(error, "renameCategory");
  }
}

/**
 * Deactivating hides a category from new entries; every past expense
 * keeps its reference and its original name in reports.
 */
export async function setCategoryActive(
  id: string,
  isActive: boolean,
): Promise<MutationResult> {
  try {
    return await transaction(async (client: PoolClient) => {
      const before = await client.query<{ name: string }>(
        `select name from expense_categories where id = $1`,
        [id],
      );
      if (!before.rows[0]) {
        return { ok: false as const, error: "That category no longer exists." };
      }
      await client.query(
        `update expense_categories set is_active = $1, updated_at = now() where id = $2`,
        [isActive, id],
      );
      await writeAudit(client, {
        entityType: "expense_category",
        entityId: id,
        action: isActive ? "activate" : "deactivate",
        before: { name: before.rows[0].name },
      });
      return { ok: true as const };
    });
  } catch (error) {
    return describeMutationError(error, "setCategoryActive");
  }
}

export interface ExpenseRow {
  id: string;
  expenseDate: string;
  categoryId: string;
  categoryName: string;
  amountPaise: Paise;
  description: string;
  paymentSource: PaymentSource;
  status: "paid" | "unpaid";
  paidOn: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  createdAt: string;
}

type ExpenseDbRow = {
  id: string;
  expense_date: Date;
  category_id: string;
  category_name: string;
  amount: string;
  description: string;
  payment_source: PaymentSource;
  status: "paid" | "unpaid";
  paid_on: Date | null;
  voided_at: Date | null;
  void_reason: string | null;
  created_at: Date;
};

function mapExpense(row: ExpenseDbRow): ExpenseRow {
  return {
    id: row.id,
    expenseDate: isoDate(row.expense_date),
    categoryId: row.category_id,
    categoryName: row.category_name,
    amountPaise: dbToPaise(row.amount) ?? 0,
    description: row.description,
    paymentSource: row.payment_source,
    status: row.status,
    paidOn: row.paid_on ? isoDate(row.paid_on) : null,
    voidedAt: row.voided_at ? row.voided_at.toISOString() : null,
    voidReason: row.void_reason,
    createdAt: row.created_at.toISOString(),
  };
}

function isoDate(value: Date | string): string {
  return typeof value === "string" ? value : value.toISOString().slice(0, 10);
}

const EXPENSE_COLUMNS = `e.id, e.expense_date, e.category_id, c.name as category_name,
  e.amount, e.description, e.payment_source, e.status, e.paid_on,
  e.voided_at, e.void_reason, e.created_at`;

export interface ExpenseFilters {
  from?: string;
  to?: string;
  categoryId?: string;
  source?: PaymentSource;
  status?: "paid" | "unpaid";
  includeVoided?: boolean;
  limit?: number;
}

export async function listExpenses(
  filters: ExpenseFilters = {},
): Promise<ExpenseRow[]> {
  const conditions: string[] = [];
  const values: unknown[] = [];

  if (!filters.includeVoided) conditions.push("e.voided_at is null");
  if (filters.from) {
    values.push(filters.from);
    conditions.push(`e.expense_date >= $${values.length}`);
  }
  if (filters.to) {
    values.push(filters.to);
    conditions.push(`e.expense_date <= $${values.length}`);
  }
  if (filters.categoryId) {
    values.push(filters.categoryId);
    conditions.push(`e.category_id = $${values.length}`);
  }
  if (filters.source) {
    values.push(filters.source);
    conditions.push(`e.payment_source = $${values.length}`);
  }
  if (filters.status) {
    values.push(filters.status);
    conditions.push(`e.status = $${values.length}`);
  }

  const where = conditions.length ? `where ${conditions.join(" and ")}` : "";
  const limit = Number.isInteger(filters.limit) ? filters.limit : 200;

  const rows = await query<ExpenseDbRow>(
    `select ${EXPENSE_COLUMNS}
     from expenses e
     join expense_categories c on c.id = e.category_id
     ${where}
     order by e.expense_date desc, e.created_at desc
     limit ${limit}`,
    values,
  );
  return rows.map(mapExpense);
}

export async function getExpense(id: string): Promise<ExpenseRow | null> {
  const rows = await query<ExpenseDbRow>(
    `select ${EXPENSE_COLUMNS}
     from expenses e
     join expense_categories c on c.id = e.category_id
     where e.id = $1`,
    [id],
  );
  return rows[0] ? mapExpense(rows[0]) : null;
}

/** Expenses whose cash left the drawer/CIH on `date`. */
export async function getExpensesPaidOn(date: string): Promise<ExpenseRow[]> {
  const rows = await query<ExpenseDbRow>(
    `select ${EXPENSE_COLUMNS}
     from expenses e
     join expense_categories c on c.id = e.category_id
     where e.paid_on = $1
       and e.status = 'paid'
       and e.voided_at is null
     order by e.created_at`,
    [date],
  );
  return rows.map(mapExpense);
}

export interface CreateExpenseInput {
  expenseDate: string;
  categoryName: string;
  amountPaise: Paise;
  description?: string;
  paymentSource: PaymentSource;
  status: "paid" | "unpaid";
  paidOn?: string;
  clientRequestId: string;
}

export async function createExpense(
  input: CreateExpenseInput,
): Promise<MutationResult> {
  if (!isISODate(input.expenseDate)) {
    return { ok: false, error: "The expense date is not valid." };
  }
  const amount = assertNonNegative(input.amountPaise, "expense amount");
  if (amount === 0) {
    return { ok: false, error: "The expense amount must be more than zero." };
  }
  const paidOn =
    input.status === "paid" ? (input.paidOn ?? input.expenseDate) : null;
  if (paidOn && !isISODate(paidOn)) {
    return { ok: false, error: "The paid date is not valid." };
  }

  try {
    return await transaction(async (client: PoolClient) => {
      const category = await resolveCategory(client, input.categoryName);
      if (category.created) {
        await writeAudit(client, {
          entityType: "expense_category",
          entityId: category.id,
          action: "create",
          after: { name: category.name },
          reason: "Created while entering an expense",
        });
      }

      const description = (input.description ?? "").trim().slice(0, 500);
      const inserted = await client.query<{ id: string }>(
        `insert into expenses (
           expense_date, category_id, amount, description,
           payment_source, status, paid_on, client_request_id
         ) values ($1, $2, $3, $4, $5, $6, $7, $8)
         returning id`,
        [
          input.expenseDate,
          category.id,
          paiseToDb(amount),
          description,
          input.paymentSource,
          input.status,
          paidOn,
          input.clientRequestId,
        ],
      );
      const id = inserted.rows[0].id;

      // Unpaid expenses touch no cash. They become paid through
      // markExpensePaid, which writes the movement at that time.
      if (input.status === "paid" && paidOn) {
        await insertMovement(client, {
          movementDate: paidOn,
          movementType: "expense_payment",
          amountPaise: amount,
          description: `${category.name}${description ? ` — ${description}` : ""}`,
          referenceType: "expense",
          referenceId: id,
          account: input.paymentSource,
          direction: "out",
        });
        await flagReconciliationsFrom(
          client,
          paidOn,
          "An expense paid in cash was recorded or corrected",
        );
      }

      await writeAudit(client, {
        entityType: "expense",
        entityId: id,
        action: "create",
        after: {
          expenseDate: input.expenseDate,
          category: category.name,
          amountPaise: amount,
          description,
          paymentSource: input.paymentSource,
          status: input.status,
          paidOn,
        },
      });

      return { ok: true as const, id };
    });
  } catch (error) {
    return describeMutationError(error, "createExpense");
  }
}

export async function markExpensePaid(
  id: string,
  paidOn: string,
): Promise<MutationResult> {
  if (!isISODate(paidOn)) {
    return { ok: false, error: "The paid date is not valid." };
  }

  try {
    return await transaction(async (client: PoolClient) => {
      const rows = await client.query(
        `select id, amount, description, payment_source, status, paid_on,
                voided_at, category_id
         from expenses where id = $1 for update`,
        [id],
      );
      const expense = rows.rows[0];
      if (!expense) {
        return { ok: false as const, error: "That expense no longer exists." };
      }
      if (expense.voided_at) {
        return { ok: false as const, error: "That expense was voided." };
      }
      if (expense.status === "paid") {
        return { ok: false as const, error: "That expense is already paid." };
      }

      const category = await client.query<{ name: string }>(
        `select name from expense_categories where id = $1`,
        [expense.category_id],
      );

      const amountPaise = dbToPaise(expense.amount) ?? 0;
      await client.query(
        `update expenses set status = 'paid', paid_on = $1, updated_at = now() where id = $2`,
        [paidOn, id],
      );

      await insertMovement(client, {
        movementDate: paidOn,
        movementType: "expense_payment",
        amountPaise,
        description: `${category.rows[0]?.name ?? "Expense"}${expense.description ? ` — ${expense.description}` : ""}`,
        referenceType: "expense",
        referenceId: id,
        account: expense.payment_source,
        direction: "out",
      });

      await flagReconciliationsFrom(
        client,
        paidOn,
        "An unpaid expense was marked paid",
      );

      await writeAudit(client, {
        entityType: "expense",
        entityId: id,
        action: "mark_paid",
        before: { status: "unpaid" },
        after: { status: "paid", paidOn },
      });

      return { ok: true as const };
    });
  } catch (error) {
    return describeMutationError(error, "markExpensePaid");
  }
}

/**
 * Voiding removes the expense from reports and, if it was paid, writes
 * the cash back into the ledger dated the original payment date. Void
 * and re-enter — amounts and accounts are never edited in place.
 */
export async function voidExpense(
  id: string,
  reason: string,
): Promise<MutationResult> {
  const trimmed = reason.trim();
  if (!trimmed) {
    return { ok: false, error: "A reason is required to void an expense." };
  }

  try {
    return await transaction(async (client: PoolClient) => {
      const rows = await client.query(
        `select id, expense_date, amount, description, payment_source, status,
                paid_on, voided_at, category_id
         from expenses where id = $1 for update`,
        [id],
      );
      const expense = rows.rows[0];
      if (!expense) {
        return { ok: false as const, error: "That expense no longer exists." };
      }
      if (expense.voided_at) {
        return { ok: false as const, error: "That expense is already voided." };
      }

      const amountPaise = dbToPaise(expense.amount) ?? 0;
      await client.query(
        `update expenses set voided_at = now(), void_reason = $1, updated_at = now() where id = $2`,
        [trimmed, id],
      );

      if (expense.status === "paid" && expense.paid_on) {
        const paidOn = isoDate(expense.paid_on);
        const category = await client.query<{ name: string }>(
          `select name from expense_categories where id = $1`,
          [expense.category_id],
        );
        await insertMovement(client, {
          movementDate: paidOn,
          movementType: "expense_reversal",
          amountPaise,
          description: `Voided: ${category.rows[0]?.name ?? "Expense"}${expense.description ? ` — ${expense.description}` : ""}`,
          referenceType: "expense",
          referenceId: id,
          account: expense.payment_source,
          direction: "in",
        });
        await flagReconciliationsFrom(
          client,
          paidOn,
          "A paid expense was voided",
        );
      }

      await writeAudit(client, {
        entityType: "expense",
        entityId: id,
        action: "void",
        reason: trimmed,
        before: {
          expenseDate: isoDate(expense.expense_date),
          amountPaise,
          status: expense.status,
        },
      });

      return { ok: true as const };
    });
  } catch (error) {
    return describeMutationError(error, "voidExpense");
  }
}

function describeMutationError(
  error: unknown,
  context: string,
): { ok: false; error: string } {
  if (error instanceof FinancialDataError) {
    return { ok: false, error: error.message };
  }
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23505"
  ) {
    return { ok: false, error: "That expense was already saved once." };
  }
  console.error(`${context} failed`, error);
  return { ok: false, error: "Could not save to the database. Try again." };
}
