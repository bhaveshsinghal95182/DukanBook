-- Shop financial management system.
-- Money is NUMERIC(14,2) rupees; the TypeScript layer converts to
-- integer paise at the boundary. Nothing in this schema stores floats.

create table if not exists shop_accounting_settings (
  id smallint primary key default 1 check (id = 1),
  default_operating_float numeric(14,2) not null default 3000.00
    check (default_operating_float >= 0 and default_operating_float <= 99999999),
  opening_drawer numeric(14,2)
    check (opening_drawer is null or (opening_drawer >= 0 and opening_drawer <= 99999999)),
  opening_cih numeric(14,2)
    check (opening_cih is null or (opening_cih >= 0 and opening_cih <= 99999999)),
  opening_upi numeric(14,2)
    check (opening_upi is null or (opening_upi >= 0 and opening_upi <= 99999999)),
  opening_date date,
  configured_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Carry the legacy starting cash, if any, into the new opening drawer.
insert into shop_accounting_settings (id, opening_drawer)
select 1, shop.starting_cash from shop where shop.id = 1
on conflict (id) do nothing;

create table if not exists expense_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name <> '' and length(name) <= 60),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists expense_categories_lower_name_key
  on expense_categories (lower(name));

insert into expense_categories (name) values
  ('Kiryana Purchase'),
  ('Packaging Material'),
  ('Labour'),
  ('Ghee/Refined'),
  ('Sugar'),
  ('Barfi'),
  ('Milk Cake'),
  ('Rasgulla'),
  ('Gulab Jamun'),
  ('Electricity Bill'),
  ('Water Bill')
on conflict do nothing;

create table if not exists vendors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name <> '' and length(name) <= 80),
  phone text check (phone is null or (phone <> '' and length(phone) <= 20)),
  notes text not null default '' check (length(notes) <= 500),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists vendors_lower_name_key
  on vendors (lower(name));

insert into vendors (name) values
  ('Sameer'),
  ('Lalit'),
  ('Radhe Sham')
on conflict do nothing;

create table if not exists expenses (
  id uuid primary key default gen_random_uuid(),
  expense_date date not null,
  category_id uuid not null references expense_categories(id),
  amount numeric(14,2) not null check (amount > 0 and amount <= 99999999),
  description text not null default '' check (length(description) <= 500),
  payment_source text not null check (payment_source in ('drawer','cih')),
  status text not null default 'paid' check (status in ('unpaid','paid')),
  paid_on date,
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object'),
  client_request_id uuid unique,
  voided_at timestamptz,
  void_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by text not null default 'owner',
  check (
    (status = 'paid' and paid_on is not null)
    or (status = 'unpaid' and paid_on is null)
  )
);

create index if not exists expenses_date_idx on expenses (expense_date desc);
create index if not exists expenses_paid_on_idx on expenses (paid_on) where status = 'paid';
create index if not exists expenses_category_idx on expenses (category_id);

-- Credit received from a vendor: a liability, never a cash movement.
create table if not exists vendor_purchases (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references vendors(id),
  category_id uuid references expense_categories(id),
  purchase_date date not null,
  amount numeric(14,2) not null check (amount > 0 and amount <= 99999999),
  quantity numeric(12,3) check (quantity is null or quantity > 0),
  unit text check (unit is null or (unit <> '' and length(unit) <= 20)),
  description text not null default '' check (length(description) <= 500),
  client_request_id uuid unique,
  voided_at timestamptz,
  void_reason text,
  created_at timestamptz not null default now(),
  created_by text not null default 'owner'
);

create index if not exists vendor_purchases_vendor_idx
  on vendor_purchases (vendor_id, purchase_date desc);

create table if not exists vendor_payments (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references vendors(id),
  payment_date date not null,
  amount numeric(14,2) not null check (amount > 0 and amount <= 99999999),
  payment_source text not null check (payment_source in ('drawer','cih')),
  description text not null default '' check (length(description) <= 500),
  client_request_id uuid unique,
  voided_at timestamptz,
  void_reason text,
  created_at timestamptz not null default now(),
  created_by text not null default 'owner'
);

create index if not exists vendor_payments_vendor_idx
  on vendor_payments (vendor_id, payment_date desc);
create index if not exists vendor_payments_date_idx on vendor_payments (payment_date desc);

create table if not exists vendor_payment_allocations (
  payment_id uuid not null references vendor_payments(id),
  purchase_id uuid not null references vendor_purchases(id),
  amount numeric(14,2) not null check (amount > 0),
  primary key (payment_id, purchase_id)
);

create index if not exists vendor_payment_allocations_purchase_idx
  on vendor_payment_allocations (purchase_id);

-- The ledger. Source of truth for drawer / CIH / UPI balances.
create table if not exists cash_movements (
  id uuid primary key default gen_random_uuid(),
  movement_date date not null,
  movement_type text not null check (movement_type in (
    'expense_payment','expense_reversal',
    'vendor_payment','vendor_payment_reversal',
    'transfer','other_in','other_out',
    'cash_sale','upi_sale'
  )),
  account text check (account in ('drawer','cih','upi')),
  direction text check (direction in ('in','out')),
  source_account text check (source_account in ('drawer','cih')),
  destination_account text check (destination_account in ('drawer','cih')),
  amount numeric(14,2) not null check (amount > 0 and amount <= 99999999),
  description text not null default '' check (length(description) <= 500),
  reference_type text check (reference_type in ('expense','vendor_payment','reconciliation','manual')),
  reference_id uuid,
  reversal_of uuid references cash_movements(id),
  is_post_close boolean not null default false,
  client_request_id uuid unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by text not null default 'owner',
  check (
    (movement_type = 'transfer'
      and account is null and direction is null
      and source_account is not null and destination_account is not null
      and source_account <> destination_account)
    or
    (movement_type <> 'transfer'
      and account is not null and direction is not null
      and source_account is null and destination_account is null)
  )
);

create index if not exists cash_movements_date_idx on cash_movements (movement_date desc, id);

-- One ledger row per financial event. A double-submit with a fresh
-- client_request_id but the same reference is impossible to store.
create unique index if not exists cash_movements_reference_unique
  on cash_movements (reference_type, reference_id, movement_type)
  where reference_type in ('expense','vendor_payment','reconciliation')
    and movement_type in ('expense_payment','vendor_payment','cash_sale','upi_sale')
    and reversal_of is null;

create table if not exists daily_cash_reconciliations (
  id uuid primary key default gen_random_uuid(),
  business_date date not null unique,
  status text not null default 'draft'
    check (status in ('draft','reconciled','needs_review')),
  opening_drawer numeric(14,2) not null check (opening_drawer >= 0),
  opening_cih numeric(14,2) not null check (opening_cih >= 0),
  opening_upi numeric(14,2) not null check (opening_upi >= 0),
  target_float numeric(14,2) not null check (target_float >= 0),
  counted_drawer numeric(14,2) not null check (counted_drawer >= 0),
  cash_sales numeric(14,2) not null,
  upi_sales numeric(14,2) not null default 0 check (upi_sales >= 0),
  cash_expenses_drawer numeric(14,2) not null default 0 check (cash_expenses_drawer >= 0),
  cash_expenses_cih numeric(14,2) not null default 0 check (cash_expenses_cih >= 0),
  vendor_payments_drawer numeric(14,2) not null default 0 check (vendor_payments_drawer >= 0),
  vendor_payments_cih numeric(14,2) not null default 0 check (vendor_payments_cih >= 0),
  transfers_out numeric(14,2) not null default 0 check (transfers_out >= 0),
  transfers_in numeric(14,2) not null default 0 check (transfers_in >= 0),
  other_cash_in numeric(14,2) not null default 0 check (other_cash_in >= 0),
  other_cash_out numeric(14,2) not null default 0 check (other_cash_out >= 0),
  closing_cih numeric(14,2) not null,
  closing_upi numeric(14,2) not null,
  closing_drawer numeric(14,2) not null,
  suggested_surplus numeric(14,2) not null default 0 check (suggested_surplus >= 0),
  shortfall numeric(14,2) not null default 0 check (shortfall >= 0),
  review_reason text not null default '' check (length(review_reason) <= 1000),
  notes text not null default '' check (length(notes) <= 1000),
  finalized_at timestamptz,
  finalized_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by text not null default 'owner'
);

create table if not exists daily_cash_denominations (
  reconciliation_id uuid not null
    references daily_cash_reconciliations(id) on delete cascade,
  denomination numeric(8,2) not null check (denomination > 0),
  quantity integer not null check (quantity >= 0),
  primary key (reconciliation_id, denomination)
);

create table if not exists audit_logs (
  id bigint generated always as identity primary key,
  entity_type text not null,
  entity_id text not null,
  action text not null,
  reason text not null default '' check (length(reason) <= 500),
  before_data jsonb,
  after_data jsonb,
  actor text not null default 'owner',
  created_at timestamptz not null default now()
);

create index if not exists audit_logs_entity_idx
  on audit_logs (entity_type, entity_id, id desc);
create index if not exists audit_logs_recent_idx on audit_logs (id desc);
