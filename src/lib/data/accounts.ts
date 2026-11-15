import type { PoolClient } from "pg";

import {
  assertNonNegative,
  calculateAccountBalances,
  type AccountBalances,
  type CashAccount,
  type CashMovementLike,
  type CashMovementType,
  type Direction,
  type PhysicalAccount,
  type Paise,
} from "@/lib/accounting";
import { FinancialDataError, query, transaction } from "@/lib/db";
import { dbToPaise, paiseToDb } from "@/lib/money";
import { isISODate } from "@/lib/dates";

import { writeAudit } from "./audit";
import { getAccountOpenings } from "./settings";
import { flagReconciliationsFrom } from "./review";

export interface CashMovementRow {
  id: string;
  movementDate: string;
  type: CashMovementType;
  amountPaise: Paise;
  account: CashAccount | null;
  direction: Direction | null;
  sourceAccount: PhysicalAccount | null;
  destinationAccount: PhysicalAccount | null;
  description: string;
  referenceType: string | null;
  referenceId: string | null;
  reversalOf: string | null;
  isPostClose: boolean;
  createdAt: string;
}

type MovementDbRow = {
  id: string;
  movement_date: Date | string;
  movement_type: CashMovementType;
  account: CashAccount | null;
  direction: Direction | null;
  source_account: PhysicalAccount | null;
  destination_account: PhysicalAccount | null;
  amount: string;
  description: string;
  reference_type: string | null;
  reference_id: string | null;
  reversal_of: string | null;
  is_post_close: boolean;
  created_at: Date;
};

function isoDate(value: Date | string): string {
  return typeof value === "string" ? value : value.toISOString().slice(0, 10);
}

export function mapMovementRow(row: MovementDbRow): CashMovementRow {
  return {
    id: row.id,
    movementDate: isoDate(row.movement_date),
    type: row.movement_type,
    amountPaise: dbToPaise(row.amount) ?? 0,
    account: row.account,
    direction: row.direction,
    sourceAccount: row.source_account,
    destinationAccount: row.destination_account,
    description: row.description,
    referenceType: row.reference_type,
    referenceId: row.reference_id,
    reversalOf: row.reversal_of,
    isPostClose: row.is_post_close,
    createdAt: row.created_at.toISOString(),
  };
}

const MOVEMENT_COLUMNS = `id, movement_date, movement_type, account, direction,
  source_account, destination_account, amount, description,
  reference_type, reference_id, reversal_of, is_post_close, created_at`;

function toEngineMovement(row: CashMovementRow): CashMovementLike {
  return {
    type: row.type,
    amountPaise: row.amountPaise,
    account: row.account,
    direction: row.direction,
    sourceAccount: row.sourceAccount,
    destinationAccount: row.destinationAccount,
  };
}

/** Balance of every account from the openings up to (excluding) `date`. */
export async function getBalancesBefore(
  date: string,
): Promise<AccountBalances | null> {
  const openings = await getAccountOpenings();
  if (!openings) return null;

  const rows = await query<MovementDbRow>(
    `select ${MOVEMENT_COLUMNS} from cash_movements where movement_date < $1`,
    [date],
  );
  return calculateAccountBalances(
    openings,
    rows.map(mapMovementRow).map(toEngineMovement),
  );
}

/** Balance of every account from the openings through (including) `date`. */
export async function getBalancesThrough(
  date: string,
): Promise<AccountBalances | null> {
  const openings = await getAccountOpenings();
  if (!openings) return null;

  const rows = await query<MovementDbRow>(
    `select ${MOVEMENT_COLUMNS} from cash_movements where movement_date <= $1`,
    [date],
  );
  return calculateAccountBalances(
    openings,
    rows.map(mapMovementRow).map(toEngineMovement),
  );
}

export interface MovementFilter {
  from?: string;
  to?: string;
  type?: CashMovementType;
  limit?: number;
}

export async function listCashMovements(
  filter: MovementFilter = {},
): Promise<CashMovementRow[]> {
  const conditions: string[] = [];
  const values: unknown[] = [];

  if (filter.from) {
    values.push(filter.from);
    conditions.push(`movement_date >= $${values.length}`);
  }
  if (filter.to) {
    values.push(filter.to);
    conditions.push(`movement_date <= $${values.length}`);
  }
  if (filter.type) {
    values.push(filter.type);
    conditions.push(`movement_type = $${values.length}`);
  }

  const where = conditions.length ? `where ${conditions.join(" and ")}` : "";
  const limit = filter.limit ?? 150;

  const rows = await query<MovementDbRow>(
    `select ${MOVEMENT_COLUMNS}
     from cash_movements
     ${where}
     order by movement_date desc, created_at desc
     limit ${Number.isInteger(limit) ? limit : 150}`,
    values,
  );
  return rows.map(mapMovementRow);
}

export async function getMovementById(
  id: string,
): Promise<CashMovementRow | null> {
  const rows = await query<MovementDbRow>(
    `select ${MOVEMENT_COLUMNS} from cash_movements where id = $1`,
    [id],
  );
  return rows[0] ? mapMovementRow(rows[0]) : null;
}

export type MutationResult = { ok: true } | { ok: false; error: string };

export interface TransferInput {
  date: string;
  from: PhysicalAccount;
  to: PhysicalAccount;
  amountPaise: Paise;
  description?: string;
  clientRequestId: string;
  /** Set when the transfer is the surplus move after a day's count. */
  isPostClose?: boolean;
  reconciliationId?: string;
}

/** Moves money between the drawer and CIH. Never revenue, never expense. */
export async function createTransfer(input: TransferInput): Promise<MutationResult> {
  if (!isISODate(input.date)) {
    return { ok: false, error: "The transfer date is not valid." };
  }
  if (input.from === input.to) {
    return { ok: false, error: "A transfer needs two different accounts." };
  }
  const amount = assertNonNegative(input.amountPaise, "transfer amount");
  if (amount === 0) {
    return { ok: false, error: "A transfer must be more than zero." };
  }

  try {
    await transaction(async (client: PoolClient) => {
      await insertMovement(client, {
        movementDate: input.date,
        movementType: "transfer",
        amountPaise: amount,
        description:
          input.description?.trim() ||
          `Transfer ${input.from === "drawer" ? "drawer → CIH" : "CIH → drawer"}`,
        referenceType: input.reconciliationId ? "reconciliation" : "manual",
        referenceId: input.reconciliationId ?? null,
        sourceAccount: input.from,
        destinationAccount: input.to,
        isPostClose: input.isPostClose ?? false,
        clientRequestId: input.clientRequestId,
      });

      await writeAudit(client, {
        entityType: "cash_transfer",
        entityId: input.clientRequestId,
        action: "create",
        after: {
          date: input.date,
          from: input.from,
          to: input.to,
          amountPaise: amount,
          isPostClose: input.isPostClose ?? false,
        },
      });

      await flagReconciliationsFrom(
        client,
        input.date,
        "A cash transfer was recorded or corrected",
      );
    });
    return { ok: true };
  } catch (error) {
    return describeMutationError(error, "createTransfer");
  }
}

export interface OtherMovementInput {
  date: string;
  account: CashAccount;
  kind: "other_in" | "other_out";
  amountPaise: Paise;
  description: string;
  clientRequestId: string;
}

/** Cash added to or withdrawn from an account outside sales and expenses. */
export async function createOtherMovement(
  input: OtherMovementInput,
): Promise<MutationResult> {
  if (!isISODate(input.date)) {
    return { ok: false, error: "The date is not valid." };
  }
  const amount = assertNonNegative(input.amountPaise, "amount");
  if (amount === 0) {
    return { ok: false, error: "The amount must be more than zero." };
  }
  const description = input.description.trim();
  if (!description) {
    return {
      ok: false,
      error: "Say what this money was — a description is required.",
    };
  }

  try {
    await transaction(async (client: PoolClient) => {
      await insertMovement(client, {
        movementDate: input.date,
        movementType: input.kind,
        amountPaise: amount,
        description,
        referenceType: "manual",
        referenceId: null,
        account: input.account,
        direction: input.kind === "other_in" ? "in" : "out",
        clientRequestId: input.clientRequestId,
      });

      await writeAudit(client, {
        entityType: "cash_movement",
        entityId: input.clientRequestId,
        action: "create",
        after: {
          date: input.date,
          account: input.account,
          kind: input.kind,
          amountPaise: amount,
          description,
        },
      });

      await flagReconciliationsFrom(
        client,
        input.date,
        "Other cash in/out was recorded or corrected",
      );
    });
    return { ok: true };
  } catch (error) {
    return describeMutationError(error, "createOtherMovement");
  }
}

/**
 * Voids a manual transfer or adjustment by writing the opposite
 * movement. The original row stays — the ledger is append-only.
 */
export async function voidManualMovement(
  id: string,
  reason: string,
): Promise<MutationResult> {
  const trimmed = reason.trim();
  if (!trimmed) {
    return { ok: false, error: "A reason is required to void an entry." };
  }

  try {
    return await transaction(async (client: PoolClient) => {
      const rows = await client.query<MovementDbRow>(
        `select ${MOVEMENT_COLUMNS} from cash_movements where id = $1 for update`,
        [id],
      );
      const original = rows.rows[0] ? mapMovementRow(rows.rows[0]) : null;
      if (!original) {
        return { ok: false, error: "That ledger entry no longer exists." };
      }
      if (original.reversalOf) {
        return { ok: false, error: "Reversals themselves cannot be voided." };
      }
      if (
        original.referenceType === "expense" ||
        original.referenceType === "vendor_payment" ||
        original.referenceType === "reconciliation"
      ) {
        return {
          ok: false,
          error:
            "Void this from the expense, vendor payment or day close it belongs to.",
        };
      }
      if (original.type === "cash_sale" || original.type === "upi_sale") {
        return { ok: false, error: "Posted sales can only be changed by re-saving the day." };
      }

      // Already reversed?
      const reversal = await client.query(
        `select 1 from cash_movements where reversal_of = $1 limit 1`,
        [id],
      );
      if (reversal.rows.length > 0) {
        return { ok: false, error: "This entry was already voided." };
      }

      if (original.type === "transfer") {
        await insertMovement(client, {
          movementDate: original.movementDate,
          movementType: "transfer",
          amountPaise: original.amountPaise,
          description: `Reversal: ${original.description}`,
          referenceType: "manual",
          referenceId: null,
          sourceAccount: original.destinationAccount!,
          destinationAccount: original.sourceAccount!,
          isPostClose: original.isPostClose,
          reversalOf: original.id,
        });
      } else {
        await insertMovement(client, {
          movementDate: original.movementDate,
          movementType:
            original.type === "other_in" ? "other_out" : "other_in",
          amountPaise: original.amountPaise,
          description: `Reversal: ${original.description}`,
          referenceType: "manual",
          referenceId: null,
          account: original.account!,
          direction: original.direction === "in" ? "out" : "in",
          reversalOf: original.id,
        });
      }

      await writeAudit(client, {
        entityType: "cash_movement",
        entityId: original.id,
        action: "void",
        reason: trimmed,
        before: original,
      });

      await flagReconciliationsFrom(
        client,
        original.movementDate,
        "A manual cash movement was voided",
      );

      return { ok: true };
    });
  } catch (error) {
    return describeMutationError(error, "voidManualMovement");
  }
}

export interface InsertMovementArgs {
  movementDate: string;
  movementType: CashMovementType;
  amountPaise: Paise;
  description: string;
  referenceType: "expense" | "vendor_payment" | "reconciliation" | "manual";
  referenceId: string | null;
  account?: CashAccount;
  direction?: Direction;
  sourceAccount?: PhysicalAccount;
  destinationAccount?: PhysicalAccount;
  isPostClose?: boolean;
  reversalOf?: string;
  clientRequestId?: string;
}

/** Single insert point for the ledger — keeps the row shape consistent. */
export async function insertMovement(
  client: PoolClient,
  args: InsertMovementArgs,
): Promise<string> {
  const rows = await client.query<{ id: string }>(
    `insert into cash_movements (
       movement_date, movement_type, account, direction,
       source_account, destination_account, amount, description,
       reference_type, reference_id, reversal_of, is_post_close,
       client_request_id
     ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     returning id`,
    [
      args.movementDate,
      args.movementType,
      args.account ?? null,
      args.direction ?? null,
      args.sourceAccount ?? null,
      args.destinationAccount ?? null,
      paiseToDb(args.amountPaise),
      args.description.slice(0, 500),
      args.referenceType,
      args.referenceId,
      args.reversalOf ?? null,
      args.isPostClose ?? false,
      args.clientRequestId ?? null,
    ],
  );
  return rows.rows[0].id;
}

function describeMutationError(error: unknown, context: string): MutationResult {
  if (error instanceof FinancialDataError) {
    return { ok: false, error: error.message };
  }
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23505"
  ) {
    return { ok: false, error: "That entry was already saved once." };
  }
  console.error(`${context} failed`, error);
  return { ok: false, error: "Could not save to the database. Try again." };
}
