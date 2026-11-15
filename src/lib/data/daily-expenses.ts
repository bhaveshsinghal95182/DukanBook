import type { PoolClient } from "pg";

import { assertNonNegative, type Paise } from "@/lib/accounting";
import { query, transaction } from "@/lib/db";
import { isISODate, todayISO } from "@/lib/dates";
import { dbToPaise, paiseToDb } from "@/lib/money";

import { writeAudit } from "./audit";

export type MutationResult = { ok: true } | { ok: false; error: string };

export interface DailyExpenseRow {
  id: string;
  businessDate: string;
  amountPaise: Paise;
  description: string;
  createdAt: string;
}

type DailyExpenseDbRow = {
  id: string;
  business_date: string;
  amount: string;
  description: string;
  created_at: Date;
};

function toRow(row: DailyExpenseDbRow): DailyExpenseRow {
  return {
    id: row.id,
    businessDate: row.business_date,
    amountPaise: dbToPaise(row.amount) ?? 0,
    description: row.description,
    createdAt: row.created_at.toISOString(),
  };
}

const COLUMNS = `id, business_date, amount, description, created_at`;

export async function listDailyExpenses(
  date: string,
): Promise<DailyExpenseRow[]> {
  const rows = await query<DailyExpenseDbRow>(
    `select ${COLUMNS}
     from daily_expenses
     where business_date = $1 and voided_at is null
     order by created_at`,
    [date],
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

export interface AddDailyExpenseInput {
  date: string;
  amountPaise: Paise;
  description?: string;
}

/** Adds an expense to one day. The row is tied to the business date. */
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
      const inserted = await client.query<{ id: string }>(
        `insert into daily_expenses (business_date, amount, description)
         values ($1, $2, $3)
         returning id`,
        [input.date, paiseToDb(amount), description],
      );

      await writeAudit(client, {
        entityType: "daily_expense",
        entityId: inserted.rows[0].id,
        action: "create",
        after: {
          date: input.date,
          amountPaise: amount,
          description,
        },
      });
    });
    return { ok: true };
  } catch (error) {
    console.error("addDailyExpense failed", error);
    return { ok: false, error: "Could not save the expense. Try again." };
  }
}

/** Soft-deletes an expense entered on a day. The row stays for the trail. */
export async function voidDailyExpense(id: string): Promise<MutationResult> {
  try {
    return await transaction(async (client: PoolClient) => {
      const rows = await client.query<{
        business_date: string;
        amount: string;
        description: string;
      }>(
        `update daily_expenses
         set voided_at = now()
         where id = $1 and voided_at is null
         returning business_date, amount, description`,
        [id],
      );
      const row = rows.rows[0];
      if (!row) {
        return { ok: false as const, error: "That expense no longer exists." };
      }

      await writeAudit(client, {
        entityType: "daily_expense",
        entityId: id,
        action: "void",
        before: {
          date: row.business_date,
          amountPaise: dbToPaise(row.amount) ?? 0,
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
