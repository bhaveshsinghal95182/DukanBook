# DukanBook

A shop finance book for a halwai business. One sheet per business day: the
closing drawer count, two cash-in-hand piles, and the expenses paid that day.
Sales come out of the cash movement, never typed in.

Stack: Next.js 16.4.6 (App Router, server actions), React 19.3.1, PostgreSQL via
`pg`, Tailwind CSS 4. No ORM. Money is `numeric(14,2)` in Postgres and integer
paise in TypeScript.

## The maths

CIH3 is the total cash in hand and is always the sum of the two piles:

```
CIH3 = CIH1 + CIH2
```

A day's sales are what the cash in hand proves:

```
sales = CIH3 − previous CIH3 + expenses
```

The previous CIH3 is the last saved day before this one. A first day with no
day before it is measured against the starting cash in hand from Settings, so
the pile that was already in the shop is not counted as that day's sales.

The closing drawer is stored as the counted figure. The notes and coins that
stay in the drawer are the unrecorded float that carries into the next day, so
there is no opening drawer to enter. Expenses are the day's `daily_expenses`
rows, voided ones excluded.

`src/lib/accounting/README.md` explains the engine and the negative-sales case.

## Architecture

```
src/lib/accounting/   pure functions, integer paise, no React/Next/db
src/lib/data/         SQL, transactions, audit rows
src/app/              pages and server actions (auth + validation + revalidate)
src/components/       render only; never compute money
migrations/*.sql      versioned schema
scripts/migrate.mjs   migration runner
```

Saving a day runs in a database transaction and writes an audit row. Saving the
same date again updates that day in place. Expenses are voided rather than
deleted, so the audit trail keeps the original amount.

## Schema

| Table | Purpose |
| --- | --- |
| `shop_accounting_settings` | starting cash in hand and its date (one row) |
| `expense_categories` | writable categories, soft-deactivate |
| `daily_expenses` | dated amount, category, void column |
| `daily_cash_reconciliations` | one row per saved day: drawer, CIH1, CIH2, notes |
| `audit_logs` | entity, action, reason, before/after JSON |
| `schema_migrations` | applied migration files |

CIH3 is derived from CIH1 + CIH2 and is not a column. Migration `006_prune.sql`
drops the old ledger, vendor and expense tables and the unused reconciliation
columns; earlier migrations are kept so a fresh database still builds.

## Pages

| Route | What it does |
| --- | --- |
| `/` | today's drawer, CIH and sales, plus the last saved days |
| `/close`, `/close/[date]` | enter the drawer, CIH1, CIH2 and the day's expenses |
| `/cash` | latest day and a paginated list of saved days |
| `/history` | every saved day, grouped by month and paginated |
| `/reports` | one month of sales, expenses by category and daily rows |
| `/settings` | starting cash, categories, audit trail, CSV, lock |

## Run locally

Node 20.9 or newer, pnpm, and Docker for the local database.

```sh
docker compose up -d
cp .env.example .env.local     # fill in DATABASE_URL, APP_PIN, SESSION_SECRET
pnpm install
pnpm db:migrate
pnpm dev
```

Open http://localhost:3000. To run against the local Docker database, point
`DATABASE_URL` at `postgres://dukanbook:dukanbook@127.0.0.1:55432/dukanbook` and
leave `DATABASE_URL_UNPOOLED` empty.

`pnpm db:migrate` is idempotent. It records applied files in `schema_migrations`
and only runs what is new. To reset a development database:

```sh
docker exec dukanbook-db psql -U dukanbook -d dukanbook -c \
  "truncate daily_expenses, daily_cash_reconciliations, audit_logs;"
```

On Neon, run the same SQL through the direct URL:
`psql "$DATABASE_URL_UNPOOLED" -c "truncate ..."`.

Then clear the starting cash in Settings.

## Commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | dev server |
| `pnpm build` | production build |
| `pnpm start` | run the build |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm lint` | eslint |
| `pnpm test` | accounting unit tests (node:test via tsx) |
| `pnpm db:migrate` | apply new migrations |

Use pnpm. The lockfile is `pnpm-lock.yaml`.

## Environment

| Name | Value |
| --- | --- |
| `DATABASE_URL` | pooled Postgres URL (Neon host contains `-pooler`). `POSTGRES_URL` also works |
| `DATABASE_URL_UNPOOLED` | direct Postgres URL, used only by `pnpm db:migrate` |
| `APP_PIN` | the PIN that opens the book, six digits or longer |
| `SESSION_SECRET` | random string, 32 characters or more |

Generate a secret with `openssl rand -base64 32`.

## Neon

This checkout is linked to a Neon project through `.neon` and `neon.ts`.
The app uses the **pooled** `DATABASE_URL`; migrations use the **direct**
`DATABASE_URL_UNPOOLED`, because PgBouncer's transaction mode can break
session-level work.

```sh
neon login                 # once per machine
neon init -y               # link the project and write neon.ts
neon env pull              # DATABASE_URL, DATABASE_URL_UNPOOLED, NEON_*
pnpm db:migrate            # applies migrations/ over the direct URL
neon deploy                # applies the neon.ts branch policy
```

Take a dump before a destructive migration:
`pg_dump "$DATABASE_URL_UNPOOLED" > backup.sql`.

## Vercel

The app is linked to a Vercel project. The build is the standard `next build`;
no extra configuration is needed.

```sh
vercel link                # once per machine
vercel env add DATABASE_URL production         # pooled Neon URL
vercel env add DATABASE_URL_UNPOOLED production
vercel env add APP_PIN production              # not the development PIN
vercel env add SESSION_SECRET production
vercel deploy --prod -y
```

Migrations run from the machine, not during the build: `pnpm db:migrate`
against the production branch. See [docs/SECURITY.md](docs/SECURITY.md) for the
audit and the deployment settings.

## Security

`docs/SECURITY.md` lists what was checked, what was fixed and what is left.

- One PIN, HMAC-signed cookie, 30-day session. Changing `APP_PIN` logs out every
  existing session.
- Every page and every server action calls `requireSession()`. `/api/export`
  returns 401 without a cookie.
- CSP with a per-request nonce, plus HSTS, `X-Frame-Options: DENY`, `nosniff`,
  `Referrer-Policy` and `Permissions-Policy`.
- All SQL values are bind parameters. No `dangerouslySetInnerHTML`.
- CSV cells that start with a formula character are neutralised.

## Using the book

- **Save the day.** Count the notes and coins in the drawer, enter CIH1 and
  CIH2, add the day's expenses, then save. The sales figure appears as you
  type.
- **Correct a day.** Open it from History or Cash, change the numbers and save
  again. The row is updated in place and the change goes to the audit trail.
- **Add an expense.** Type a category and the list narrows; a new name is saved
  as a category. Remove an expense with its Remove button; the row is voided,
  not deleted.
- **Start the book.** Set the starting cash in hand and its date in Settings.
  The first day is measured against it.
- **Export.** Settings and History download the days and expenses as CSV.
- **Lock the book.** Settings signs the device out. The PIN works on every
  device.

## Notes

- One shop per deployment. No signup, no second book.
- Dates roll over at midnight in `Asia/Kolkata`. `date` columns are read as raw
  `YYYY-MM-DD` strings so a timezone cannot shift them.
- `numeric` money becomes paise at the data layer. No float arithmetic touches a
  balance.
- Keep Neon backups, or download the CSVs from time to time.
- The PIN lives in the environment, not the UI. Change `APP_PIN` and redeploy.
