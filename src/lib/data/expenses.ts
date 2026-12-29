import type { PoolClient } from "pg";

import { FinancialDataError, query, transaction } from "@/lib/db";

import { writeAudit } from "./audit";

export type MutationResult =
  | { ok: true; id?: string }
  | { ok: false; error: string };

export interface CategoryRow {
  id: string;
  name: string;
  isActive: boolean;
}

export async function listCategories(
  includeInactive = false,
): Promise<CategoryRow[]> {
  const rows = await query<{ id: string; name: string; is_active: boolean }>(
    `select id, name, is_active
     from expense_categories
     ${includeInactive ? "" : "where is_active"}
     order by name`,
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    isActive: row.is_active,
  }));
}

/**
 * Finds a category by name (case-insensitive) or creates it.
 * Runs inside the caller's transaction so an expense and its new
 * category commit together.
 */
export async function resolveCategory(
  client: PoolClient,
  name: string,
): Promise<{ id: string; name: string; created: boolean }> {
  const trimmed = name.trim().slice(0, 60);
  if (!trimmed) {
    throw new FinancialDataError("Pick or type a category for the expense.");
  }

  const existing = await client.query<{ id: string; name: string }>(
    `select id, name from expense_categories where lower(name) = lower($1)`,
    [trimmed],
  );
  if (existing.rows[0]) {
    return {
      id: existing.rows[0].id,
      name: existing.rows[0].name,
      created: false,
    };
  }

  const created = await client.query<{ id: string; name: string }>(
    `insert into expense_categories (name) values ($1) returning id, name`,
    [trimmed],
  );
  return {
    id: created.rows[0].id,
    name: created.rows[0].name,
    created: true,
  };
}

export async function createCategory(name: string): Promise<MutationResult> {
  const trimmed = name.trim();
  if (!trimmed) {
    return { ok: false, error: "The category needs a name." };
  }

  try {
    return await transaction(async (client: PoolClient) => {
      const category = await resolveCategory(client, trimmed);
      if (category.created) {
        await writeAudit(client, {
          entityType: "expense_category",
          entityId: category.id,
          action: "create",
          after: { name: category.name },
        });
        return { ok: true as const, id: category.id };
      }
      return { ok: false as const, error: "That category already exists." };
    });
  } catch (error) {
    return describeMutationError(error, "createCategory");
  }
}

export async function renameCategory(
  id: string,
  name: string,
): Promise<MutationResult> {
  const trimmed = name.trim();
  if (!trimmed) {
    return { ok: false, error: "The category needs a name." };
  }

  try {
    return await transaction(async (client: PoolClient) => {
      const before = await client.query<{ id: string; name: string }>(
        `select id, name from expense_categories where id = $1`,
        [id],
      );
      if (!before.rows[0]) {
        return { ok: false as const, error: "That category no longer exists." };
      }
      const clash = await client.query(
        `select 1 from expense_categories where lower(name) = lower($1) and id <> $2`,
        [trimmed, id],
      );
      if (clash.rows.length > 0) {
        return { ok: false as const, error: "Another category has that name." };
      }
      await client.query(
        `update expense_categories set name = $1, updated_at = now() where id = $2`,
        [trimmed.slice(0, 60), id],
      );
      await writeAudit(client, {
        entityType: "expense_category",
        entityId: id,
        action: "rename",
        before: { name: before.rows[0].name },
        after: { name: trimmed.slice(0, 60) },
      });
      return { ok: true as const };
    });
  } catch (error) {
    return describeMutationError(error, "renameCategory");
  }
}

/**
 * Deactivating hides a category from new entries; every past expense
 * keeps its reference and its original name in reports.
 */
export async function setCategoryActive(
  id: string,
  isActive: boolean,
): Promise<MutationResult> {
  try {
    return await transaction(async (client: PoolClient) => {
      const before = await client.query<{ name: string }>(
        `select name from expense_categories where id = $1`,
        [id],
      );
      if (!before.rows[0]) {
        return { ok: false as const, error: "That category no longer exists." };
      }
      await client.query(
        `update expense_categories set is_active = $1, updated_at = now() where id = $2`,
        [isActive, id],
      );
      await writeAudit(client, {
        entityType: "expense_category",
        entityId: id,
        action: isActive ? "activate" : "deactivate",
        before: { name: before.rows[0].name },
      });
      return { ok: true as const };
    });
  } catch (error) {
    return describeMutationError(error, "setCategoryActive");
  }
}

function describeMutationError(
  error: unknown,
  context: string,
): { ok: false; error: string } {
  if (error instanceof FinancialDataError) {
    return { ok: false, error: error.message };
  }
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23505"
  ) {
    return { ok: false, error: "That category already exists." };
  }
  console.error(`${context} failed`, error);
  return { ok: false, error: "Could not save to the database. Try again." };
}
