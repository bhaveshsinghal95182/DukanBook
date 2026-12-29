import type { PoolClient } from "pg";

import {
  calculateDrawerDay,
  calculateSalesPaise,
  type Paise,
} from "@/lib/accounting";
import { query, transaction } from "@/lib/db";
import { isISODate, todayISO } from "@/lib/dates";
import { dbToPaise, paiseToDb } from "@/lib/money";

import { writeAudit } from "./audit";
import { getStartingCihPaise } from "./settings";

export type MutationResult = { ok: true } | { ok: false; error: string };

/** One saved day. CIH3 is derived, never stored. */
export interface DayRecord {
  id: string;
  businessDate: string;
  closingDrawerPaise: Paise;
  cih1Paise: Paise;
  cih2Paise: Paise;
  cih3Paise: Paise;
  /** Everything entered as an expense on this day. */
  expensesPaise: Paise;
  /** CIH3 growth plus expenses: what the shop sold this day. */
  salesPaise: Paise;
  notes: string;
}

type DayDbRow = {
  id: string;
  business_date: string;
  closing_drawer: string;
  cih1: string;
  cih2: string;
  notes: string;
  expenses_total: string;
  prev_cih3: string | null;
};

const DAY_COLUMNS = `id, business_date, closing_drawer, cih1, cih2, notes`;

function toRecord(row: DayDbRow, startingCihPaise: Paise): DayRecord {
  const cih1 = dbToPaise(row.cih1) ?? 0;
  const cih2 = dbToPaise(row.cih2) ?? 0;
  const cih3 = cih1 + cih2;
  const previousCih3 = dbToPaise(row.prev_cih3 ?? null) ?? startingCihPaise;
  const expenses = dbToPaise(row.expenses_total) ?? 0;

  return {
    id: row.id,
    businessDate: row.business_date,
    closingDrawerPaise: dbToPaise(row.closing_drawer) ?? 0,
    cih1Paise: cih1,
    cih2Paise: cih2,
    cih3Paise: cih3,
    expensesPaise: expenses,
    salesPaise: calculateSalesPaise({
      todayCih3Paise: cih3,
      previousCih3Paise: previousCih3,
      expensesPaise: expenses,
    }),
    notes: row.notes,
  };
}

const EXPENSES_CTE = `day_expenses as (
  select business_date, sum(amount) as total
  from daily_expenses
  where voided_at is null
  group by business_date
)`;

export async function getDayRecord(date: string): Promise<DayRecord | null> {
  const startingCihPaise = await getStartingCihPaise();
  const rows = await query<DayDbRow>(
    `select ${DAY_COLUMNS},
            coalesce((
              select sum(x.amount) from daily_expenses x
              where x.business_date = d.business_date and x.voided_at is null
            ), 0) as expenses_total,
            coalesce((
              select p.cih1 + p.cih2 from daily_cash_reconciliations p
              where p.business_date < d.business_date
              order by p.business_date desc
              limit 1
            ), $2) as prev_cih3
     from daily_cash_reconciliations d
     where d.business_date = $1`,
    [date, paiseToDb(startingCihPaise)],
  );
  return rows[0] ? toRecord(rows[0], startingCihPaise) : null;
}

export interface ListDayOptions {
  limit?: number;
  offset?: number;
}

/** Newest first. The previous CIH3 is still read from the full history. */
export async function listDayRecords(
  options: ListDayOptions = {},
): Promise<DayRecord[]> {
  const startingCihPaise = await getStartingCihPaise();
  const limit = Number.isInteger(options.limit) ? Math.max(1, options.limit!) : 30;
  const offset = Number.isInteger(options.offset) ? Math.max(0, options.offset!) : 0;

  const rows = await query<DayDbRow>(
    `with ordered as (
       select d.id, d.business_date, d.closing_drawer, d.cih1, d.cih2, d.notes,
              lag(d.cih1 + d.cih2) over (order by d.business_date) as prev_cih3
       from daily_cash_reconciliations d
     ),
     ${EXPENSES_CTE}
     select o.*, coalesce(e.total, 0) as expenses_total
     from ordered o
     left join day_expenses e on e.business_date = o.business_date
     order by o.business_date desc
     limit $1 offset $2`,
    [limit, offset],
  );
  return rows.map((row) => toRecord(row, startingCihPaise));
}

/** Every saved day, newest first. Used by the CSV export. */
export async function listAllDayRecords(): Promise<DayRecord[]> {
  const startingCihPaise = await getStartingCihPaise();
  const rows = await query<DayDbRow>(
    `with ordered as (
       select d.id, d.business_date, d.closing_drawer, d.cih1, d.cih2, d.notes,
              lag(d.cih1 + d.cih2) over (order by d.business_date) as prev_cih3
       from daily_cash_reconciliations d
     ),
     ${EXPENSES_CTE}
     select o.*, coalesce(e.total, 0) as expenses_total
     from ordered o
     left join day_expenses e on e.business_date = o.business_date
     order by o.business_date desc`,
  );
  return rows.map((row) => toRecord(row, startingCihPaise));
}

/** Every saved day in a date range, newest first. Used by the monthly report. */
export async function listDayRecordsInRange(
  from: string,
  to: string,
): Promise<DayRecord[]> {
  const startingCihPaise = await getStartingCihPaise();
  const rows = await query<DayDbRow>(
    `with ordered as (
       select d.id, d.business_date, d.closing_drawer, d.cih1, d.cih2, d.notes,
              lag(d.cih1 + d.cih2) over (order by d.business_date) as prev_cih3
       from daily_cash_reconciliations d
     ),
     ${EXPENSES_CTE}
     select o.*, coalesce(e.total, 0) as expenses_total
     from ordered o
     left join day_expenses e on e.business_date = o.business_date
     where o.business_date >= $1 and o.business_date <= $2
     order by o.business_date desc`,
    [from, to],
  );
  return rows.map((row) => toRecord(row, startingCihPaise));
}

export async function countDayRecords(): Promise<number> {
  const rows = await query<{ count: string }>(
    `select count(*) as count from daily_cash_reconciliations`,
  );
  return Number(rows[0]?.count ?? 0);
}

/**
 * CIH3 of the most recent day before `date`. A day with no day before it
 * is measured against the starting cash in hand, not against zero.
 */
export async function getPreviousCih3Paise(date: string): Promise<Paise> {
  const rows = await query<{ cih3: string | null }>(
    `select cih1 + cih2 as cih3
     from daily_cash_reconciliations
     where business_date < $1
     order by business_date desc
     limit 1`,
    [date],
  );
  if (rows[0]) return dbToPaise(rows[0].cih3) ?? 0;
  return getStartingCihPaise();
}

export interface SaveDrawerDayInput {
  date: string;
  closingDrawerPaise: Paise;
  cih1Paise: Paise;
  cih2Paise: Paise;
  notes?: string;
}

/**
 * Saves one day's drawer and cash in hand. The opening drawer is not asked
 * for and not stored as a real figure: what sits in the drawer in the
 * morning is the unrecorded ghost cash plus the small notes, so there is
 * nothing useful to enter. CIH3 is always CIH1 + CIH2. Saving the same date
 * again updates that day in place.
 */
export async function saveDrawerDay(
  input: SaveDrawerDayInput,
): Promise<MutationResult> {
  if (!isISODate(input.date) || input.date > todayISO()) {
    return { ok: false, error: "That date is not a valid business day." };
  }

  let totals;
  try {
    totals = calculateDrawerDay({
      closingDrawerPaise: input.closingDrawerPaise,
      cih1Paise: input.cih1Paise,
      cih2Paise: input.cih2Paise,
    });
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Those numbers are not valid.",
    };
  }

  const notes = (input.notes ?? "").trim().slice(0, 1000);

  try {
    await transaction(async (client: PoolClient) => {
      const existing = await client.query<{ id: string }>(
        `select id from daily_cash_reconciliations
         where business_date = $1 for update`,
        [input.date],
      );

      if (existing.rows[0]) {
        await client.query(
          `update daily_cash_reconciliations
           set closing_drawer = $1,
               cih1 = $2,
               cih2 = $3,
               notes = $4,
               updated_at = now()
           where id = $5`,
          [
            paiseToDb(input.closingDrawerPaise),
            paiseToDb(input.cih1Paise),
            paiseToDb(input.cih2Paise),
            notes,
            existing.rows[0].id,
          ],
        );
      } else {
        await client.query(
          `insert into daily_cash_reconciliations (
             business_date, closing_drawer, cih1, cih2, notes
           ) values ($1, $2, $3, $4, $5)`,
          [
            input.date,
            paiseToDb(input.closingDrawerPaise),
            paiseToDb(input.cih1Paise),
            paiseToDb(input.cih2Paise),
            notes,
          ],
        );
      }

      await writeAudit(client, {
        entityType: "drawer_sheet",
        entityId: input.date,
        action: existing.rows[0] ? "update" : "create",
        after: {
          date: input.date,
          closingDrawerPaise: input.closingDrawerPaise,
          cih1Paise: input.cih1Paise,
          cih2Paise: input.cih2Paise,
          cih3Paise: totals.cih3Paise,
        },
      });
    });
    return { ok: true };
  } catch (error) {
    console.error("saveDrawerDay failed", error);
    return { ok: false, error: "Could not save the day. Try again." };
  }
}
