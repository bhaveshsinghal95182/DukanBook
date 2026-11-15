-- Baseline: the original simple cash book, unchanged.
-- Kept for compatibility; the finance system in 002 does not use these.

create table if not exists shop (
  id smallint primary key default 1 check (id = 1),
  starting_cash numeric(12,2)
    check (
      starting_cash is null
      or (starting_cash >= 0 and starting_cash <= 99999999)
    ),
  updated_at timestamptz not null default now()
);

insert into shop (id) values (1) on conflict (id) do nothing;

create table if not exists days (
  id bigint generated always as identity primary key,
  date date not null unique,
  closing_cash numeric(12,2)
    check (
      closing_cash is null
      or (closing_cash >= 0 and closing_cash <= 99999999)
    ),
  expenses jsonb not null default '[]'::jsonb
    check (jsonb_typeof(expenses) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
