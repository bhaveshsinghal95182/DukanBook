# Security audit

Date: 2026-11-14. Scope: the whole app in this repository, plus the Neon and
Vercel deployment path. No external penetration test was run. Everything below
came from reading the code and exercising the running app.

## What was checked

- Authentication and session handling (`src/lib/auth.ts`, `src/app/actions.ts`).
- Authorisation on every page, server action and API route.
- SQL construction in `src/lib/data/*`, including every interpolated fragment.
- Output escaping in components and in the CSV export.
- Secrets in the repository and in client bundles.
- Headers, CSP and cookie attributes.
- Dependency advisories (`pnpm audit --prod`).
- Database connection behaviour on serverless.

## Findings and fixes

| # | Finding | Severity | Status |
|---|---|---|---|
| 1 | No CSP or hardening headers. The app could be framed, and any injected script would run with full access. | Medium | Fixed |
| 2 | CSV export wrote user text as-is. A description starting with `=` opened as a live formula in Excel or Sheets. | Medium | Fixed |
| 3 | The session cookie stayed valid for 30 days after `APP_PIN` changed, so a leaked PIN could not be revoked by changing it. | Medium | Fixed |
| 4 | `pg` pool had no serverless lifetime hook. Vercel can freeze an instance and tear down an idle connection mid-query. | Medium | Fixed |
| 5 | `x-powered-by: Next.js` advertised the framework version. | Low | Fixed |
| 6 | Reusing the development PIN `123456` in production would make the PIN trivial to guess. | High if reused | Fixed by deployment (random PIN, see below) |

### 1. Headers and CSP

`src/proxy.ts` adds a per-request nonce and a policy of `default-src 'self'`,
`object-src 'none'`, `base-uri 'self'`, `form-action 'self'`,
`frame-ancestors 'none'`. Next.js stamps the nonce on its own scripts. Styles
stay `'unsafe-inline'` because the UI uses inline style attributes (the
segmented control sets a grid). Every page is server-rendered, so a fresh nonce
is always available.

`next.config.ts` sets HSTS, `X-Content-Type-Options`, `X-Frame-Options`,
`Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy` and turns
off `x-powered-by`.

### 2. CSV injection

`neutraliseFormula` in `src/app/api/export/route.ts` prefixes a cell with `'`
when it starts with `=`, `+`, `@`, tab or carriage return. A leading minus is
only neutralised when the rest is not a plain number, so negative amounts stay
numeric. Verified with a description of
`=HYPERLINK("http://evil","click")`; the exported cell became
`'=HYPERLINK("http://evil","click")`.

### 3. Session revocation

The session signature now uses `HMAC(SESSION_SECRET + ":" + APP_PIN)`. Changing
the PIN invalidates every existing cookie. The cookie keeps `httpOnly`,
`sameSite=lax`, `secure` in production and a 30-day expiry.

### 4. Vercel pool lifetime

`src/lib/db.ts` calls `attachDatabasePool(pool)` from `@vercel/functions`. It is
a no-op outside Vercel. `pg` is already in Next's server-external list, so it is
not bundled.

## Checked and found sound

- **SQL injection.** Every user value is a bind parameter. The only string
  interpolation into SQL is column lists and `limit`, and each limit is checked
  with `Number.isInteger`.
- **XSS.** No `dangerouslySetInnerHTML`, no `innerHTML`, no `eval`. React
  escapes all user text.
- **Authorisation.** The `(book)` layout calls `requireSession()`, so every page
  under it is guarded. All 19 server actions call `requireSession()` before
  reading the form. `/api/export` returns 401 without a cookie (verified).
- **CSRF.** Server actions use Next.js' built-in Origin check. The session cookie
  is `SameSite=Lax`. The only GET endpoint is a read-only CSV export.
- **Error leakage.** User-facing failures are generic. SQL details go to the
  server log only.
- **Secrets.** No `.env` file is tracked. `.env.local` is ignored. No secrets are
  exposed through `NEXT_PUBLIC_*`; there are none.
- **Dependencies.** `pnpm audit --prod` reports no known vulnerabilities.
- **Money handling.** Integer paise in TypeScript, `NUMERIC(14,2)` in Postgres,
  conversions only in `src/lib/money.ts`.

## Residual risk

- The login rate limit (8 tries per 10 minutes) is an in-memory map. On Vercel
  it is per instance and resets on a cold start. A strong PIN is the main
  defence. A shared store would fix it if the app ever gets more traffic.
- The app has one shared PIN, no per-user accounts, no second factor, and a
  30-day session. That matches the single-shop brief. Treat the PIN like a
  password.
- Anyone with the Neon credentials can read and change the data. Keep
  `DATABASE_URL` only in Vercel and in local `.env.local`.
- There is no automated backup. Use Neon's history or download the CSVs.

## Deployment settings

Vercel environment variables:

| Name | Value |
| --- | --- |
| `DATABASE_URL` | Neon **pooled** URL (`-pooler` host) |
| `DATABASE_URL_UNPOOLED` | Neon **direct** URL, used by `pnpm db:migrate` |
| `APP_PIN` | a random PIN, not the development one |
| `SESSION_SECRET` | `openssl rand -base64 32` |

The production deployment uses a generated 8-digit PIN, delivered to the owner
separately. Change it with `vercel env` and redeploy; existing sessions drop
because the PIN is part of the session signature.
