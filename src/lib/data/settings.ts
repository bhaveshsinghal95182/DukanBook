import type { PoolClient } from "pg";

import { assertNonNegative, type Paise } from "@/lib/accounting";
import {
  FinancialDataError,
  describeSqlError,
  query,
  transaction,
} from "@/lib/db";
import { isISODate } from "@/lib/dates";
import { dbToPaise, paiseToDb } from "@/lib/money";

import { writeAudit } from "./audit";

export interface AccountingSettings {
  openingCihPaise: Paise | null;
  openingDate: string | null;
}

export async function getAccountingSettings(): Promise<AccountingSettings> {
  const rows = await query<{
    opening_cih: string | null;
    opening_date: string | null;
  }>(
    `select opening_cih, opening_date
     from shop_accounting_settings
     where id = 1`,
  );

  const row = rows[0];
  if (!row) {
    throw new FinancialDataError(
      "Accounting settings are missing. Run the database migrations.",
      "settings_missing",
    );
  }

  return {
    openingCihPaise: dbToPaise(row.opening_cih),
    openingDate: row.opening_date,
  };
}

/**
 * The cash in hand the book starts from. It is the CIH3 that a first day
 * with no day before it is measured against, so the pile that was already
 * in the shop is not counted as that day's sales.
 */
export async function getStartingCihPaise(): Promise<Paise> {
  const rows = await query<{ opening_cih: string | null }>(
    `select opening_cih from shop_accounting_settings where id = 1`,
  );
  return dbToPaise(rows[0]?.opening_cih) ?? 0;
}

export interface SaveStartingCashInput {
  startingCihPaise: Paise;
  startingDate: string;
}

/**
 * Saves the starting cash in hand and the date it belongs to. Only the
 * baseline moves; recorded days keep their own numbers.
 */
export async function saveStartingCash(
  input: SaveStartingCashInput,
): Promise<void> {
  const amount = assertNonNegative(
    input.startingCihPaise,
    "starting cash in hand",
  );
  if (!isISODate(input.startingDate)) {
    throw new FinancialDataError("The starting date is not a valid date.");
  }

  try {
    await transaction(async (client: PoolClient) => {
      const beforeRows = await client.query<{
        opening_cih: string | null;
        opening_date: string | null;
      }>(
        `select opening_cih, opening_date
         from shop_accounting_settings
         where id = 1
         for update`,
      );
      const before = beforeRows.rows[0];

      await client.query(
        `update shop_accounting_settings
         set opening_cih = $1,
             opening_date = $2,
             updated_at = now()
         where id = 1`,
        [paiseToDb(amount), input.startingDate],
      );

      await writeAudit(client, {
        entityType: "settings",
        entityId: "shop",
        action: "update",
        before: before
          ? {
              startingCihPaise: dbToPaise(before.opening_cih),
              startingDate: before.opening_date,
            }
          : undefined,
        after: {
          startingCihPaise: amount,
          startingDate: input.startingDate,
        },
        reason: "Starting cash in hand saved",
      });
    });
  } catch (error) {
    describeSqlError(error, "saveStartingCash");
  }
}
