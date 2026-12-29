# DukanBook — Implementation Plan (Milestone 0)

> **Superseded.** The vendor, expense and ledger modules described below were
> removed in migration `006_prune.sql`. The app is now the day-sheet book
> described in the README: drawer count, CIH1, CIH2 and daily expenses. This
> document is kept as the record of the original build, not as current design.

Date: 2026-11-14 · Status: approved for build

## 1. Current state (inspection results)

Stack:

- Next.js 16.4.6 (App Router, Turbopack, server actions) + React 19.3.1.
- Tailwind CSS 4. Design system: warm paper background, amber accent, Fraunces/Inter fonts, card layout (`src/app/globals.css`).
- Postgres via `pg` 8.23 with a module-scoped pool (`src/lib/db.ts`). **No Drizzle, no ORM.** Hand-written SQL is the existing convention, so the finance layer stays on `pg` + versioned SQL migrations.
- Auth: single PIN, HMAC-signed cookie, 30-day session (`src/lib/auth.ts`). Every page and server action calls `requireSession()`.
- Dates: all business dates are `YYYY-MM-DD` strings resolved in `Asia/Kolkata` (`src/lib/dates.ts`).

Current schema (local Postgres in Docker, port 55432):

- `shop(id, starting_cash numeric, updated_at)` — one row.
- `days(date unique, closing_cash numeric(12,2), expenses jsonb, created_at, updated_at)` — the simple cash book. **Zero rows, never deployed.**

Current sales logic (`src/lib/book.ts`): `sales = closing − opening + cash expenses`, opening carried from the most recent earlier closing. This is the special case of the new drawer reconciliation with no transfers, no CIH and no vendor payments — the concept is preserved, not discarded.

Reusable as-is: `auth.ts`, `db.ts`, `dates.ts`, design system, header/nav shell, server-action form pattern, login page, manifest/icons, Playwright test harness.

## 2. Decisions

1. **No stack change.** `pg` + SQL. A tiny migration runner (`scripts/migrate.mjs` + `migrations/*.sql` + `schema_migrations`) replaces the old single-shot setup script.
2. **Money.** NUMERIC(14,2) columns in Postgres. Integer paise everywhere in TypeScript. Conversion happens only in `src/lib/money.ts` (`parseRupeeInput`, `dbToPaise`, `paiseToDb`). No float arithmetic in any calculation.
3. **Accounting engine.** `src/lib/accounting/` holds pure functions with explicit typed inputs, zero imports from React/Next/db. Unit tested with `pnpm test` (node:test via tsx). The PRD acceptance tests A–I are the test suite's backbone.
4. **Layering.** `src/lib/data/*` does transactions, audit rows and SQL. `src/app/*/actions.ts` do auth + validation + revalidate, and call the data layer. Components render; they never compute money.
5. **Accounts.** `drawer`, `cih`, `upi` — one `cash_movements` ledger is the source of truth for balances; balances = opening settings + movements. Cached snapshots are not used in v1.
6. **Corrections.** No hard deletes of financial rows. `void` writes a reason, a reversal movement where cash was involved, and an audit row. Void + re-enter replaces in-place editing of financial fields.
7. **Reconciliation integrity.** Saving a finalized day upserts the two ledger rows it owns (`cash_sale`, `upi_sale`). Any financial change dated on/before a finalized day flags that day and every later finalized day `needs_review`; the numbers are only refreshed when the user explicitly re-saves that day.
8. **Legacy.** `days` and `shop` stay in the database untouched. The UI stops using them. `shop.starting_cash`, if set, is copied to the new opening drawer balance during migration.

## 3. New tables (migration 002)

| Table | Purpose |
| --- | --- |
| `shop_accounting_settings` | opening drawer/CIH/UPI, opening date, default operating float (one row) |
| `expense_categories` | writable categories, soft-deactivate, unique on `lower(name)`, seeded with the 11 named categories |
| `expenses` | dated, category, amount, source (drawer/cih), status paid/unpaid, `paid_on`, void columns |
| `vendors` | seeded Sameer / Lalit / Radhe Sham, soft-deactivate |
| `vendor_purchases` | credit received — liability only, never cash |
| `vendor_payments` | cash out + liability reduction, source drawer/cih |
| `vendor_payment_allocations` | FIFO or explicit purchase allocation |
| `cash_movements` | the ledger: type, account or source→destination, amount, reference, `is_post_close` |
| `daily_cash_reconciliations` | one row per business date: openings snapshot, count, derived sales, status |
| `daily_cash_denominations` | per-denomination quantities for a reconciliation |
| `audit_logs` | entity, action, reason, before/after JSON |

Integrity features: partial unique index prevents a second ledger row for the same expense payment / vendor payment / reconciliation posting; `client_request_id uuid unique` on every financial insert stops double-submits; DB checks keep transfer rows and single-account rows mutually exclusive; amount checks `> 0`.

## 4. Pages

- `/` dashboard (today's overview + quick actions)
- `/reconcile` and `/reconcile/[date]` — daily close
- `/expenses`, `/expenses/new`, `/expenses/[id]`
- `/vendors`, `/vendors/[id]`, `/vendors/[id]/purchase`, `/vendors/[id]/pay`
- `/cash` — balances, ledger, transfers, other cash in/out
- `/history` — reconciliation history (replaces the old day list)
- `/reports` — monthly analytics
- `/settings` — openings/float, categories, audit trail

Mobile bottom nav: Today · Expenses · Vendors · Cash · Close. Desktop header carries the full set.

## 5. Build order

1. `money.ts` (paise) + `dates.ts` additions.
2. Accounting engine + unit tests (acceptance A–I first).
3. Migrations + runner, applied to the local DB.
4. Data layer.
5. Server actions.
6. UI (nav shell first, then each page).
7. Retire `book.ts`/`validate.ts`/old day form; update CSV export.
8. Integration test script against a scratch database.
9. Build, lint, Playwright pass, docs.
