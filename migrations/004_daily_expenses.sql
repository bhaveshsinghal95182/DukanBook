-- Expenses entered straight from a day's sheet.
--
-- This is the simple phase: one amount and a note, tied to the business
-- date. The richer expenses/vendor module stays untouched.

create table if not exists daily_expenses (
  id uuid primary key default gen_random_uuid(),
  business_date date not null,
  amount numeric(14,2) not null check (amount > 0 and amount <= 99999999),
  description text not null default '' check (length(description) <= 500),
  voided_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists daily_expenses_date_idx
  on daily_expenses (business_date desc)
  where voided_at is null;
