import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Pool } = pg;

/**
 * Migrations need a direct connection. Neon's pooled URL goes through
 * PgBouncer in transaction mode, where session-level work can fail in
 * confusing ways, so prefer the unpooled string `neon env pull` writes.
 */
const connectionString =
  process.env.DATABASE_URL_UNPOOLED ??
  process.env.DATABASE_URL ??
  process.env.POSTGRES_URL;

if (!connectionString) {
  console.error(
    "DATABASE_URL is not set. Add it to .env.local or pass it in the shell.",
  );
  process.exit(1);
}

function describeTarget(url) {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}${parsed.pathname}${parsed.search.includes("sslmode") ? " (ssl)" : ""}`;
  } catch {
    return "the configured database";
  }
}

const migrationsDir = fileURLToPath(new URL("../migrations", import.meta.url));
const pool = new Pool({ connectionString, max: 1 });

async function main() {
  console.log(`Migrating ${describeTarget(connectionString)}`);

  await pool.query(`
    create table if not exists schema_migrations (
      version text primary key,
      applied_at timestamptz not null default now(),
      script text not null
    )
  `);

  const applied = new Set(
    (
      await pool.query("select version from schema_migrations")
    ).rows.map((row) => row.version),
  );

  const files = (await readdir(migrationsDir))
    .filter((file) => file.endsWith(".sql"))
    .sort();

  if (files.length === 0) {
    console.log("No migration files found in migrations/.");
    return;
  }

  const client = await pool.connect();
  try {
    for (const file of files) {
      if (applied.has(file)) {
        console.log(`= ${file} (already applied)`);
        continue;
      }

      const sql = await readFile(`${migrationsDir}/${file}`, "utf8");

      await client.query("begin");
      try {
        await client.query(sql);
        await client.query(
          "insert into schema_migrations (version, script) values ($1, $2)",
          [file, `migrations/${file}`],
        );
        await client.query("commit");
        console.log(`+ ${file}`);
      } catch (error) {
        await client.query("rollback");
        throw error;
      }
    }
  } finally {
    client.release();
  }

  const { rows } = await pool.query(
    "select current_database() as database, current_user as user",
  );
  console.log(
    `Migrations complete on ${rows[0].database} (as ${rows[0].user}).`,
  );
}

main()
  .catch((error) => {
    console.error(
      "Migration failed:",
      error instanceof Error ? error.message : error,
    );
    process.exitCode = 1;
  })
  .finally(() => pool.end());
