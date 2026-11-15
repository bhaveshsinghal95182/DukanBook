import { attachDatabasePool } from "@vercel/functions";
import { Pool, types, type PoolClient, type QueryResultRow } from "pg";

/**
 * `date` columns are calendar dates, not instants. Postgres hands them to
 * node-postgres as a JS Date at local midnight, which in Asia/Kolkata
 * serialises to the previous UTC day. Returning the raw "YYYY-MM-DD"
 * string keeps every business date exactly as stored.
 */
types.setTypeParser(1082, (value: string) => value);

const globalForDb = globalThis as unknown as { dukanbookPool?: Pool };

function getConnectionString(): string {
  const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. Point it at your Neon Postgres database.",
    );
  }
  return url;
}

export function getPool(): Pool {
  if (!globalForDb.dukanbookPool) {
    const pool = new Pool({
      connectionString: getConnectionString(),
      max: 3,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
    pool.on("error", (error) => {
      console.error("Postgres pool error", error);
    });
    // On Vercel the function instance is frozen after the response, so an
    // idle connection can be torn down mid-query. This keeps the pool
    // alive for the instance's lifetime. It is a no-op outside Vercel.
    attachDatabasePool(pool);
    globalForDb.dukanbookPool = pool;
  }
  return globalForDb.dukanbookPool;
}

export async function query<T extends QueryResultRow>(
  text: string,
  values: unknown[] = [],
): Promise<T[]> {
  const result = await getPool().query<T>(text, values);
  return result.rows;
}

/**
 * Runs `fn` inside one transaction. Financial operations that touch
 * several tables always go through this so they either fully apply
 * or fully roll back.
 */
export async function transaction<T>(
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("begin");
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (error) {
    try {
      await client.query("rollback");
    } catch {
      // The connection is already broken; release will handle it.
    }
    throw error;
  } finally {
    client.release();
  }
}

/** A user-facing error the UI can show as-is. */
export class FinancialDataError extends Error {
  readonly code: string;

  constructor(message: string, code = "invalid") {
    super(message);
    this.name = "FinancialDataError";
    this.code = code;
  }
}

/** Postgres unique-constraint violation — a double submit or duplicate row. */
export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23505"
  );
}

export function describeSqlError(error: unknown, context: string): never {
  if (isUniqueViolation(error)) {
    throw new FinancialDataError(
      "That entry looks like a duplicate — it was already saved.",
      "duplicate",
    );
  }
  console.error(`${context} failed`, error);
  throw new FinancialDataError(
    "Could not save to the database. Try again.",
    "database",
  );
}
