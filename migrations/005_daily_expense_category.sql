-- A day-sheet expense now carries the category it belongs to, so the day
-- sheet, the Expenses screen and the reports read one list. The expenses
-- table with its payment source, status and vendor workflow is no longer
-- used by the UI.

alter table daily_expenses
  add column if not exists category_id uuid references expense_categories(id);

create index if not exists daily_expenses_category_idx
  on daily_expenses (category_id)
  where voided_at is null;

-- Existing notes become categories, so no old row loses its label.
insert into expense_categories (name)
select distinct initcap(trim(description))
from daily_expenses
where trim(description) <> ''
on conflict do nothing;

update daily_expenses d
set category_id = c.id
from expense_categories c
where d.category_id is null
  and trim(d.description) <> ''
  and lower(c.name) = lower(trim(d.description));
