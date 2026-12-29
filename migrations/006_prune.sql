-- Prune the finance module the day-sheet book never used.
--
-- The app now records five numbers per business day, the day's expenses and
-- categories. Everything below was either empty or a duplicate of the day
-- sheet, so it is removed rather than kept "just in case": an unused table
-- is a second source of truth that eventually drifts.
--
-- Kept:
--   shop_accounting_settings   starting cash in hand
--   expense_categories         the category list
--   daily_expenses             money spent on a day
--   daily_cash_reconciliations one row per saved day
--   audit_logs                 the trail
--   schema_migrations          the runner

drop table if exists daily_cash_denominations;

drop table if exists vendor_payment_allocations;
drop table if exists vendor_payments;
drop table if exists vendor_purchases;
drop table if exists vendors;

drop table if exists expenses;
drop table if exists cash_movements;

-- Legacy simple book from 001. `days` is empty and `shop` only held the
-- starting cash that was already copied into shop_accounting_settings.
drop table if exists days;
drop table if exists shop;

-- The day sheet writes the drawer count, CIH1, CIH2 and their sum. Every
-- other column belonged to the old reconciliation: openings, float, UPI,
-- vendor payments, transfers and the review workflow. They were always
-- written as zero or a constant.
alter table daily_cash_reconciliations
  drop column if exists status,
  drop column if exists opening_drawer,
  drop column if exists opening_cih,
  drop column if exists opening_upi,
  drop column if exists target_float,
  drop column if exists counted_drawer,
  drop column if exists cash_sales,
  drop column if exists upi_sales,
  drop column if exists cash_expenses_drawer,
  drop column if exists cash_expenses_cih,
  drop column if exists vendor_payments_drawer,
  drop column if exists vendor_payments_cih,
  drop column if exists transfers_out,
  drop column if exists transfers_in,
  drop column if exists other_cash_in,
  drop column if exists other_cash_out,
  drop column if exists closing_cih,
  drop column if exists closing_upi,
  drop column if exists suggested_surplus,
  drop column if exists shortfall,
  drop column if exists review_reason,
  drop column if exists finalized_at,
  drop column if exists finalized_by,
  drop column if exists created_by,
  -- CIH3 is always CIH1 + CIH2, so storing it invites a second truth.
  drop column if exists cih3;

-- Only the starting cash in hand and its date feed the day sheet.
alter table shop_accounting_settings
  drop column if exists default_operating_float,
  drop column if exists opening_drawer,
  drop column if exists opening_upi,
  drop column if exists configured_at;
