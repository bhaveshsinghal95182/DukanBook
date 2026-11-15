import type { PoolClient } from "pg";

import {
  assertNonNegative,
  type AccountOpenings,
  type Paise,
} from "@/lib/accounting";
import { DEFAULT_OPERATING_FLOAT_PAISE } from "@/lib/accounting/constants";
import { transaction, query, FinancialDataError, describeSqlError } from "@/lib/db";
import { dbToPaise, paiseToDb } from "@/lib/money";
import { isISODate } from "@/lib/dates";

import { writeAudit } from "./audit";
import { flagAllReconciliations } from "./review";

export interface AccountingSettings {
  defaultOperatingFloatPaise: Paise;
  openingDrawerPaise: Paise | null;
  openingCihPaise: Paise | null;
  openingUpiPaise: Paise | null;
  openingDate: string | null;
  configuredAt: string | null;
}

export async function getAccountingSettings(): Promise<AccountingSettings> {
  const rows = await query<{
    default_operating_float: string;
    opening_drawer: string | null;
    opening_cih: string | null;
    opening_upi: string | null;
    opening_date: string | null;
    configured_at: Date | null;
  }>(
    `select default_operating_float, opening_drawer, opening_cih,
            opening_upi, opening_date, configured_at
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
    defaultOperatingFloatPaise: dbToPaise(row.default_operating_float) ?? 0,
    openingDrawerPaise: dbToPaise(row.opening_drawer),
    openingCihPaise: dbToPaise(row.opening_cih),
    openingUpiPaise: dbToPaise(row.opening_upi),
    openingDate: row.opening_date,
    configuredAt: row.configured_at ? row.configured_at.toISOString() : null,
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
    throw describeSqlError(error, "saveStartingCash");
  }
}

export async function isConfigured(): Promise<boolean> {
  const settings = await getAccountingSettings();
  return (
    settings.openingDrawerPaise !== null &&
    settings.openingCihPaise !== null &&
    settings.openingUpiPaise !== null &&
    settings.configuredAt !== null
  );
}

/** Account opening balances for the ledger, or null before first-run setup. */
export async function getAccountOpenings(): Promise<AccountOpenings | null> {
  const settings = await getAccountingSettings();
  if (
    settings.openingDrawerPaise === null ||
    settings.openingCihPaise === null ||
    settings.openingUpiPaise === null
  ) {
    return null;
  }
  return {
    drawerPaise: settings.openingDrawerPaise,
    cihPaise: settings.openingCihPaise,
    upiPaise: settings.openingUpiPaise,
  };
}

export interface SaveSettingsInput {
  defaultOperatingFloatPaise: Paise;
  openingDrawerPaise: Paise;
  openingCihPaise: Paise;
  openingUpiPaise: Paise;
  openingDate: string;
}

export async function saveAccountingSettings(
  input: SaveSettingsInput,
): Promise<void> {
  const operatingFloat = assertNonNegative(
    input.defaultOperatingFloatPaise,
    "operating float",
  );
  const drawer = assertNonNegative(input.openingDrawerPaise, "opening drawer");
  const cih = assertNonNegative(input.openingCihPaise, "opening CIH");
  const upi = assertNonNegative(input.openingUpiPaise, "opening UPI");
  if (!isISODate(input.openingDate)) {
    throw new FinancialDataError("The opening date is not a valid date.");
  }

  try {
    await transaction(async (client: PoolClient) => {
      const beforeRows = await client.query<{
        default_operating_float: string;
        opening_drawer: string | null;
        opening_cih: string | null;
        opening_upi: string | null;
        opening_date: string | null;
        configured_at: Date | null;
      }>(
        `select default_operating_float, opening_drawer, opening_cih,
                opening_upi, opening_date, configured_at
         from shop_accounting_settings
         where id = 1
         for update`,
      );
      const before = beforeRows.rows[0];

      await client.query(
        `update shop_accounting_settings
         set default_operating_float = $1,
             opening_drawer = $2,
             opening_cih = $3,
             opening_upi = $4,
             opening_date = $5,
             configured_at = now(),
             updated_at = now()
         where id = 1`,
        [
          paiseToDb(operatingFloat),
          paiseToDb(drawer),
          paiseToDb(cih),
          paiseToDb(upi),
          input.openingDate,
        ],
      );

      // Openings are the base of every balance. Moving them changes every
      // closed day's numbers, so those days need an explicit re-save.
      const openingsChanged =
        before?.opening_drawer !== paiseToDb(drawer) ||
        before?.opening_cih !== paiseToDb(cih) ||
        before?.opening_upi !== paiseToDb(upi) ||
        before?.opening_date !== input.openingDate;
      if (openingsChanged) {
        await flagAllReconciliations(
          client,
          "The opening balances were changed",
        );
      }

      await writeAudit(client, {
        entityType: "settings",
        entityId: "shop",
        action: "save",
        before: before
          ? {
              defaultOperatingFloatPaise:
                dbToPaise(before.default_operating_float) ?? 0,
              openingDrawerPaise: dbToPaise(before.opening_drawer),
              openingCihPaise: dbToPaise(before.opening_cih),
              openingUpiPaise: dbToPaise(before.opening_upi),
              openingDate: before.opening_date,
            }
          : undefined,
        after: {
          defaultOperatingFloatPaise: operatingFloat,
          openingDrawerPaise: drawer,
          openingCihPaise: cih,
          openingUpiPaise: upi,
          openingDate: input.openingDate,
        },
        reason: "Opening balances and float saved",
      });
    });
  } catch (error) {
    describeSqlError(error, "saveAccountingSettings");
  }
}

export interface SaveOpeningDrawerInput {
  openingDrawerPaise: Paise;
  openingDate: string;
}

/**
 * The first day's opening drawer. Every later day takes its opening from
 * the previous day's closing, so this is only the starting value.
 */
export async function saveOpeningDrawer(
  input: SaveOpeningDrawerInput,
): Promise<void> {
  const drawer = assertNonNegative(input.openingDrawerPaise, "opening drawer");
  if (!isISODate(input.openingDate)) {
    throw new FinancialDataError("The opening date is not a valid date.");
  }

  try {
    await transaction(async (client: PoolClient) => {
      const beforeRows = await client.query<{
        opening_drawer: string | null;
        opening_date: string | null;
      }>(
        `select opening_drawer, opening_date
         from shop_accounting_settings
         where id = 1
         for update`,
      );
      const before = beforeRows.rows[0];

      await client.query(
        `update shop_accounting_settings
         set opening_drawer = $1,
             opening_date = $2,
             opening_cih = coalesce(opening_cih, 0),
             opening_upi = coalesce(opening_upi, 0),
             configured_at = now(),
             updated_at = now()
         where id = 1`,
        [paiseToDb(drawer), input.openingDate],
      );

      await writeAudit(client, {
        entityType: "settings",
        entityId: "shop",
        action: "save_opening_drawer",
        before: before
          ? {
              openingDrawerPaise: dbToPaise(before.opening_drawer),
              openingDate: before.opening_date,
            }
          : undefined,
        after: {
          openingDrawerPaise: drawer,
          openingDate: input.openingDate,
        },
        reason: "Opening drawer saved",
      });
    });
  } catch (error) {
    describeSqlError(error, "saveOpeningDrawer");
  }
}

/** Suggested float for a new day: yesterday's target, else the default. */
export async function getSuggestedTargetFloatPaise(
  beforeDate: string,
): Promise<Paise> {
  const rows = await query<{ target_float: string }>(
    `select target_float
     from daily_cash_reconciliations
     where business_date < $1
     order by business_date desc
     limit 1`,
    [beforeDate],
  );
  if (rows[0]) {
    return dbToPaise(rows[0].target_float) ?? DEFAULT_OPERATING_FLOAT_PAISE;
  }
  const settings = await getAccountingSettings();
  return settings.defaultOperatingFloatPaise;
}
