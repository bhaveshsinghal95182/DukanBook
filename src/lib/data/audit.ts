import type { PoolClient } from "pg";

import { query } from "@/lib/db";

export interface AuditEntry {
  entityType: string;
  entityId: string;
  action: string;
  reason?: string;
  before?: unknown;
  after?: unknown;
  actor?: string;
}

/**
 * Writes one audit row. Always called with the same client as the
 * change it describes, so the audit and the change commit together.
 */
export async function writeAudit(
  client: PoolClient,
  entry: AuditEntry,
): Promise<void> {
  await client.query(
    `insert into audit_logs (entity_type, entity_id, action, reason, before_data, after_data, actor)
     values ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7)`,
    [
      entry.entityType,
      entry.entityId,
      entry.action,
      entry.reason ?? "",
      entry.before === undefined ? null : JSON.stringify(entry.before),
      entry.after === undefined ? null : JSON.stringify(entry.after),
      entry.actor ?? "owner",
    ],
  );
}

export interface AuditRow {
  id: number;
  entityType: string;
  entityId: string;
  action: string;
  reason: string;
  actor: string;
  createdAt: string;
  beforeData: unknown;
  afterData: unknown;
}

export interface AuditPage {
  entries: AuditRow[];
  total: number;
}

export async function listAudit(options: {
  limit?: number;
  offset?: number;
} = {}): Promise<AuditPage> {
  const limit = Number.isInteger(options.limit) ? Math.max(1, options.limit!) : 20;
  const offset = Number.isInteger(options.offset) ? Math.max(0, options.offset!) : 0;

  const [rows, totalRows] = await Promise.all([
    query<{
      id: number;
      entity_type: string;
      entity_id: string;
      action: string;
      reason: string;
      actor: string;
      created_at: Date;
      before_data: unknown;
      after_data: unknown;
    }>(
      `select id, entity_type, entity_id, action, reason, actor,
              created_at, before_data, after_data
       from audit_logs
       order by id desc
       limit $1 offset $2`,
      [limit, offset],
    ),
    query<{ count: string }>(`select count(*) as count from audit_logs`),
  ]);

  return {
    entries: rows.map((row) => ({
      id: row.id,
      entityType: row.entity_type,
      entityId: row.entity_id,
      action: row.action,
      reason: row.reason,
      actor: row.actor,
      createdAt: row.created_at.toISOString(),
      beforeData: row.before_data,
      afterData: row.after_data,
    })),
    total: Number(totalRows[0]?.count ?? 0),
  };
}
