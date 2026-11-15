import type { PoolClient } from "pg";

/**
 * Marks every finalized reconciliation on or after `fromDate` as
 * "needs review". Called whenever a financial record changes, because
 * a correction ripples into every later opening balance. The stored
 * numbers of those days are NOT touched — the owner must explicitly
 * open and re-save each affected day.
 */
export async function flagReconciliationsFrom(
  client: PoolClient,
  fromDate: string,
  reason: string,
): Promise<void> {
  await client.query(
    `update daily_cash_reconciliations
     set status = 'needs_review',
         review_reason = case
           when review_reason = '' then $2
           else review_reason || '; ' || $2
         end,
         updated_at = now()
     where business_date >= $1
       and status = 'reconciled'`,
    [fromDate, reason.slice(0, 500)],
  );
}

/**
 * Opening balances feed every later balance, so changing them invalidates
 * every closed day, not just the ones on or after a date. Same rule as
 * `flagReconciliationsFrom`: stored numbers stay until re-saved.
 */
export async function flagAllReconciliations(
  client: PoolClient,
  reason: string,
): Promise<void> {
  await client.query(
    `update daily_cash_reconciliations
     set status = 'needs_review',
         review_reason = case
           when review_reason = '' then $1
           else review_reason || '; ' || $1
         end,
         updated_at = now()
     where status = 'reconciled'`,
    [reason.slice(0, 500)],
  );
}
