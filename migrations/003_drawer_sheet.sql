-- The simple daily drawer sheet.
--
-- For now the shop tracks five numbers per day: the opening drawer, the
-- closing drawer, and three cash-in-hand amounts (CIH1, CIH2, CIH3).
-- The existing reconciliation columns stay in place; the simple sheet
-- reuses the same table so history and exports keep working.

alter table daily_cash_reconciliations
  add column if not exists cih1 numeric(14,2) not null default 0
    check (cih1 >= 0 and cih1 <= 99999999),
  add column if not exists cih2 numeric(14,2) not null default 0
    check (cih2 >= 0 and cih2 <= 99999999),
  add column if not exists cih3 numeric(14,2) not null default 0
    check (cih3 >= 0 and cih3 <= 99999999);

create index if not exists daily_cash_reconciliations_date_idx
  on daily_cash_reconciliations (business_date desc);
