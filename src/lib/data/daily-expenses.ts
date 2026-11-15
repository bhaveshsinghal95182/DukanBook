import type { PoolClient } from "pg";

import { assertNonNegative, type Paise } from "@/lib/accounting";
import { query, transaction } from "@/lib/db";
import { isISODate, todayISO } from "@/lib/dates";
import { dbToPaise, paiseToDb } from "@/lib/money";

import { writeAudit } from "./audit";
import { resolveCategory } from "./expenses";

export type MutationResult = { ok: true } | { ok: false; error: string };

export interface DailyExpenseRow {
  id: string;
  businessDate: string;
  amountPaise: Paise;
  categoryId: string | null;
  categoryName: string;
  description: string;
  voidedAt: string | null;
  createdAt: string;
}

type DailyExpenseDbRow = {
  id: string;
  business_date: string;
  amount: string;
  category_id: string | null;
  category_name: string;
  description: string;
  voided_at: Date | null;
  created_at: Date;
};

function toRow(row: DailyExpenseDbRow): DailyExpenseRow {
  return {
    id: row.id,
    businessDate: row.business_date,
    amountPaise: dbToPaise(row.amount) ?? 0,
    categoryId: row.category_id,
    categoryName: row.category_name,
    description: row.description,
    voidedAt: row.voided_at ? row.voided_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
  };
}

const COLUMNS = `d.id, d.business_date, d.amount, d.category_id,
  d.description, d.voided_at, d.created_at,
  coalesce(c.name, 'Uncategorised') as category_name`;
const FROM = `from daily_expenses d
  left join expense_categories c on c.id = d.category_id`;

export async function listDailyExpenses(
  date: string,
): Promise<DailyExpenseRow[]> {
  const rows = await query<DailyExpenseDbRow>(
    `select ${COLUMNS}
     ${FROM}
     where d.business_date = $1 and d.voided_at is null
     order by d.created_at`,
    [date],
  );
  return rows.map(toRow);
}

/** Expenses between two business dates, oldest day first. */
export async function listDailyExpensesInRange(
  from: string,
  to: string,
  options: { includeVoided?: boolean } = {},
): Promise<DailyExpenseRow[]> {
  const rows = await query<DailyExpenseDbRow>(
    `select ${COLUMNS}
     ${FROM}
     where d.business_date >= $1 and d.business_date <= $2
       ${options.includeVoided ? "" : "and d.voided_at is null"}
     order by d.business_date, d.created_at`,
    [from, to],
  );
  return rows.map(toRow);
}

/** Every expense ever entered, for the spreadsheet export. */
export async function listAllDailyExpenses(
  options: { includeVoided?: boolean } = {},
): Promise<DailyExpenseRow[]> {
  const rows = await query<DailyExpenseDbRow>(
    `select ${COLUMNS}
     ${FROM}
     ${options.includeVoided ? "" : "where d.voided_at is null"}
     order by d.business_date, d.created_at`,
  );
  return rows.map(toRow);
}

export async function getDailyExpenseTotal(date: string): Promise<Paise> {
  const rows = await query<{ total: string }>(
    `select coalesce(sum(amount), 0) as total
     from daily_expenses
     where business_date = $1 and voided_at is null`,
    [date],
  );
  return dbToPaise(rows[0]?.total) ?? 0;
}

export interface CategoryTotal {
  categoryName: string;
  totalPaise: Paise;
  count: number;
}

/** What the month was spent on, biggest first. */
export async function summariseDailyExpenses(
  from: string,
  to: string,
): Promise<CategoryTotal[]> {
  const rows = await query<{ category_name: string; total: string; count: string }>(
    `select coalesce(c.name, 'Uncategorised') as category_name,
            sum(d.amount) as total,
            count(*) as count
     from daily_expenses d
     left join expense_categories c on c.id = d.category_id
     where d.business_date >= $1 and d.business_date <= $2
       and d.voided_at is null
     group by coalesce(c.name, 'Uncategorised')
     order by sum(d.amount) desc`,
    [from, to],
  );
  return rows.map((row) => ({
    categoryName: row.category_name,
    totalPaise: dbToPaise(row.total) ?? 0,
    count: Number(row.count),
  }));
}

export interface AddDailyExpenseInput {
  date: string;
  amountPaise: Paise;
  categoryName: string;
  description?: string;
}

/**
 * Adds an expense to one day. The category is matched by name and created
 * when it is new, so the same box both picks an existing category and
 * adds one to the list. The row is tied to the business date.
 */
export async function addDailyExpense(
  input: AddDailyExpenseInput,
): Promise<MutationResult> {
  if (!isISODate(input.date) || input.date > todayISO()) {
    return { ok: false, error: "That date is not a valid business day." };
  }

  let amount: Paise;
  try {
    amount = assertNonNegative(input.amountPaise, "expense amount");
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : "That amount is not valid.",
    };
  }

  if (amount === 0) {
    return { ok: false, error: "The expense must be more than zero." };
  }

  const description = (input.description ?? "").trim().slice(0, 500);

  try {
    await transaction(async (client: PoolClient) => {
      const category = await resolveCategory(client, input.categoryName);

      const inserted = await client.query<{ id: string }>(
        `insert into daily_expenses
           (business_date, amount, category_id, description)
         values ($1, $2, $3, $4)
         returning id`,
        [input.date, paiseToDb(amount), category.id, description],
      );

      await writeAudit(client, {
        entityType: "daily_expense",
        entityId: inserted.rows[0].id,
        action: "create",
        after: {
          date: input.date,
          amountPaise: amount,
          category: category.name,
          description,
        },
      });
    });
    return { ok: true };
  } catch (error) {
    console.error("addDailyExpense failed", error);
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Could not save the expense. Try again.",
    };
  }
}

/** Soft-deletes an expense entered on a day. The row stays for the trail. */
export async function voidDailyExpense(id: string): Promise<MutationResult> {
  try {
    return await transaction(async (client: PoolClient) => {
      const found = await client.query<{
        business_date: string;
        amount: string;
        description: string;
        category_name: string | null;
      }>(
        `select d.business_date, d.amount, d.description,
                c.name as category_name
         from daily_expenses d
         left join expense_categories c on c.id = d.category_id
         where d.id = $1 and d.voided_at is null
         for update of d`,
        [id],
      );
      const row = found.rows[0];
      if (!row) {
        return { ok: false as const, error: "That expense no longer exists." };
      }

      await client.query(
        `update daily_expenses set voided_at = now() where id = $1`,
        [id],
      );

      await writeAudit(client, {
        entityType: "daily_expense",
        entityId: id,
        action: "void",
        before: {
          date: row.business_date,
          amountPaise: dbToPaise(row.amount) ?? 0,
          category: row.category_name,
          description: row.description,
        },
      });

      return { ok: true as const };
    });
  } catch (error) {
    console.error("voidDailyExpense failed", error);
    return { ok: false, error: "Could not remove the expense. Try again." };
  }
}
