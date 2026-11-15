# DukanBook

A shop finance book for a halwai business. It tracks three balances (the
operating drawer, accumulated cash in hand, and bank/UPI), the day's expenses,
vendor credit, and the daily cash count. Sales are derived from the drawer count,
never typed in.

Stack: Next.js 16.4.6 (App Router, server actions), React 19.3.1, PostgreSQL via
`pg`, Tailwind CSS 4. No ORM. Money is `numeric(14,2)` in Postgres and integer
paise in TypeScript.

## The maths

Cash sales are what the drawer can prove:

```
cash sales = counted drawer − opening drawer
           + expenses paid from the drawer
           + vendor payments paid from the drawer
           + transfers out (before the count)
           − transfers in (before the count)
           − other cash in
           + other cash out
```

Closing CIH:

```
closing CIH = opening CIH
            + transfers in (drawer → CIH)
            − transfers out (CIH → drawer)
            − expenses paid from CIH
            − vendor payments paid from CIH
            + other additions
            − other withdrawals
```

Closing bank / UPI:

```
closing UPI = opening UPI + UPI sales + other additions − other withdrawals
```

Total sales = cash sales + UPI sales. UPI never touches physical cash.

Surplus:

```
suggested surplus = closing drawer − target float
```

The float is configurable in Settings. A new day defaults to the previous day's
float. The user chooses how much to move to CIH; a transfer is neither revenue
nor an expense.

`src/lib/accounting/README.md` explains the full engine, including the ordering
rule for transfers made after counting.

## Architecture

```
src/lib/accounting/   pure functions, integer paise, no React/Next/db
src/lib/data/         SQL, transactions, audit rows
src/app/*/actions.ts  auth + validation + revalidate
src/components/       render only; never compute money
migrations/*.sql      versioned schema
scripts/migrate.mjs   migration runner
```

`cash_movements` is the ledger and the source of truth for balances. A balance is
the opening settings plus movements up to a date. Nothing is cached.

Financial changes run in a database transaction. No financial record is
hard-deleted: a void stores a reason, writes the opposite ledger movement where
cash was involved, and adds an audit row. Void and re-enter replaces editing a
financial field.

Any financial change dated on or before a finalized day flags that day and every
later finalized day `needs_review`. The numbers only refresh when the user
re-opens and saves the day again.

## Schema

| Table | Purpose |
| --- | --- |
| `shop_accounting_settings` | opening drawer/CIH/UPI, opening date, default float (one row) |
| `expense_categories` | writable categories, soft-deactivate, 11 seeded |
| `expenses` | dated, category, amount, source, paid/unpaid, void columns |
| `vendors` | 3 seeded, soft-deactivate |
| `vendor_purchases` | credit received; liability only, never cash |
| `vendor_payments` | cash out plus liability reduction |
| `vendor_payment_allocations` | FIFO or explicit purchase allocation |
| `cash_movements` | the ledger |
| `daily_cash_reconciliations` | one row per business date |
| `daily_cash_denominations` | per-denomination quantities |
| `audit_logs` | entity, action, reason, before/after JSON |

The old `shop` and `days` tables stay in the database and are no longer used.

## Pages

| Route | What it does |
| --- | --- |
| `/` | today's balances, sales, money out, vendors, last two weeks |
| `/close`, `/close/[date]` | count the drawer, see the derived sales, finalize, move the surplus |
| `/expenses` | month list, paid vs unpaid |
| `/expenses/new` | fast entry, writable category, drawer or CIH |
| `/expenses/[id]` | detail, mark paid, void |
| `/vendors` | outstanding per vendor |
| `/vendors/[id]` | ledger, credit purchase, payment, void, edit, deactivate |
| `/cash` | three balances, transfers, other in/out, ledger |
| `/history` | one row per closed day, grouped by month |
| `/reports` | monthly sales, expenses, categories, vendors |
| `/settings` | openings and float, categories, audit trail, CSV, lock |

## Run locally

Node 20.9 or newer, pnpm, and Docker for the local database.

```sh
docker compose up -d
cp .env.example .env.local     # fill in DATABASE_URL, APP_PIN, SESSION_SECRET
pnpm install
pnpm db:migrate
pnpm dev
```

Open http://localhost:3000. This checkout's `.env.local` is wired to the Neon
branch `production` (see [Neon](#neon)); the PIN is whatever `APP_PIN` is set
to there. To run against the local Docker database instead, point `DATABASE_URL`
at `postgres://dukanbook:dukanbook@127.0.0.1:55432/dukanbook` and leave
`DATABASE_URL_UNPOOLED` empty.

`pnpm db:migrate` is idempotent. It records applied files in `schema_migrations`
and only runs what is new. To reset a development database:

```sh
docker exec dukanbook-db psql -U dukanbook -d dukanbook -c \
  "truncate cash_movements, daily_cash_denominations, daily_cash_reconciliations, \
   vendor_payment_allocations, vendor_payments, vendor_purchases, expenses, audit_logs;"
```

On Neon, run the same SQL through the direct URL:
`psql "$DATABASE_URL_UNPOOLED" -c "truncate ..."`.

Then clear the opening balances in Settings.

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

- **Close the day.** Count the notes, enter UPI collected, finalize. The cash
  sales, closing balances and surplus come out of the count and the ledger.
- **Move the surplus.** After finalizing, the close page suggests the amount
  above the float. Change it if you want, then move it to CIH.
- **Record an expense.** Pick drawer or CIH. UPI is not an expense source. An
  unpaid bill does not reduce cash until it is marked paid.
- **Buy on credit.** Open the vendor, record the purchase. Cash does not move.
  Pay later from the drawer or CIH; partial payments are fine.
- **Correct a mistake.** Void the record with a reason, then enter it again. If
  the day was already closed, the day is flagged for review and the numbers
  refresh when you save it again.
- **Export.** Settings and History link three CSVs: days, expenses and ledger.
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
