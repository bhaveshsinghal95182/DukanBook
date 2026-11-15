import type { PoolClient } from "pg";

import {
  allocatePaymentFifo,
  assertNonNegative,
  calculateVendorOutstanding,
  validateVendorPaymentAmount,
  type OpenPurchase,
  type Paise,
  type PaymentSource,
} from "@/lib/accounting";
import { FinancialDataError, query, transaction } from "@/lib/db";
import { dbToPaise, paiseToDb } from "@/lib/money";
import { isISODate } from "@/lib/dates";

import { insertMovement } from "./accounts";
import { writeAudit } from "./audit";
import { resolveCategory } from "./expenses";
import { flagReconciliationsFrom } from "./review";

export type MutationResult = { ok: true; id?: string } | { ok: false; error: string };

export interface VendorRow {
  id: string;
  name: string;
  phone: string | null;
  notes: string;
  isActive: boolean;
}

export async function listVendors(
  includeInactive = false,
): Promise<VendorRow[]> {
  const rows = await query<{
    id: string;
    name: string;
    phone: string | null;
    notes: string;
    is_active: boolean;
  }>(
    `select id, name, phone, notes, is_active
     from vendors
     ${includeInactive ? "" : "where is_active"}
     order by name`,
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    phone: row.phone,
    notes: row.notes,
    isActive: row.is_active,
  }));
}

export async function getVendor(id: string): Promise<VendorRow | null> {
  const rows = await query<{
    id: string;
    name: string;
    phone: string | null;
    notes: string;
    is_active: boolean;
  }>(`select id, name, phone, notes, is_active from vendors where id = $1`, [
    id,
  ]);
  return rows[0]
    ? {
        id: rows[0].id,
        name: rows[0].name,
        phone: rows[0].phone,
        notes: rows[0].notes,
        isActive: rows[0].is_active,
      }
    : null;
}

export async function findVendorByName(name: string): Promise<VendorRow | null> {
  const trimmed = name.trim();
  if (!trimmed) return null;
  const rows = await query<{
    id: string;
    name: string;
    phone: string | null;
    notes: string;
    is_active: boolean;
  }>(
    `select id, name, phone, notes, is_active
     from vendors
     where lower(name) = lower($1)
     limit 1`,
    [trimmed],
  );
  return rows[0]
    ? {
        id: rows[0].id,
        name: rows[0].name,
        phone: rows[0].phone,
        notes: rows[0].notes,
        isActive: rows[0].is_active,
      }
    : null;
}

export async function createVendor(input: {
  name: string;
  phone?: string;
  notes?: string;
}): Promise<MutationResult> {
  const name = input.name.trim().slice(0, 80);
  if (!name) {
    return { ok: false, error: "The vendor needs a name." };
  }

  try {
    return await transaction(async (client: PoolClient) => {
      const clash = await client.query(
        `select 1 from vendors where lower(name) = lower($1)`,
        [name],
      );
      if (clash.rows.length > 0) {
        return { ok: false as const, error: "A vendor with that name already exists." };
      }
      const inserted = await client.query<{ id: string }>(
        `insert into vendors (name, phone, notes) values ($1, $2, $3) returning id`,
        [
          name,
          input.phone?.trim().slice(0, 20) || null,
          (input.notes ?? "").trim().slice(0, 500),
        ],
      );
      await writeAudit(client, {
        entityType: "vendor",
        entityId: inserted.rows[0].id,
        action: "create",
        after: { name },
      });
      return { ok: true as const, id: inserted.rows[0].id };
    });
  } catch (error) {
    return describeError(error, "createVendor");
  }
}

export async function updateVendor(
  id: string,
  input: { name?: string; phone?: string; notes?: string; isActive?: boolean },
): Promise<MutationResult> {
  try {
    return await transaction(async (client: PoolClient) => {
      const before = await client.query<{
        name: string;
        phone: string | null;
        notes: string;
        is_active: boolean;
      }>(`select name, phone, notes, is_active from vendors where id = $1 for update`, [id]);
      if (!before.rows[0]) {
        return { ok: false as const, error: "That vendor no longer exists." };
      }

      const name = input.name?.trim().slice(0, 80);
      if (name) {
        const clash = await client.query(
          `select 1 from vendors where lower(name) = lower($1) and id <> $2`,
          [name, id],
        );
        if (clash.rows.length > 0) {
          return { ok: false as const, error: "Another vendor has that name." };
        }
      }

      await client.query(
        `update vendors
         set name = coalesce($1, name),
             phone = case when $2::text is null then phone else nullif($2, '') end,
             notes = case when $3::text is null then notes else $3 end,
             is_active = coalesce($4, is_active),
             updated_at = now()
         where id = $5`,
        [
          name ?? null,
          input.phone !== undefined ? input.phone.trim().slice(0, 20) : null,
          input.notes !== undefined ? input.notes.trim().slice(0, 500) : null,
          input.isActive ?? null,
          id,
        ],
      );

      await writeAudit(client, {
        entityType: "vendor",
        entityId: id,
        action: "update",
        before: before.rows[0],
        after: input,
      });
      return { ok: true as const };
    });
  } catch (error) {
    return describeError(error, "updateVendor");
  }
}

export interface PurchaseRow {
  id: string;
  vendorId: string;
  vendorName: string;
  categoryId: string | null;
  categoryName: string | null;
  purchaseDate: string;
  amountPaise: Paise;
  quantity: number | null;
  unit: string | null;
  description: string;
  voidedAt: string | null;
  paidPaise: Paise;
  remainingPaise: Paise;
}

export interface PaymentRow {
  id: string;
  vendorId: string;
  paymentDate: string;
  amountPaise: Paise;
  paymentSource: PaymentSource;
  description: string;
  voidedAt: string | null;
}

function isoDate(value: Date | string): string {
  return typeof value === "string" ? value : value.toISOString().slice(0, 10);
}

async function getOpenPurchases(
  client: PoolClient,
  vendorId: string,
): Promise<OpenPurchase[]> {
  const rows = await client.query<{
    id: string;
    purchase_date: Date;
    amount: string;
    paid: string;
  }>(
    `select p.id, p.purchase_date, p.amount,
            coalesce((
              select sum(a.amount)
              from vendor_payment_allocations a
              join vendor_payments pay on pay.id = a.payment_id
              where a.purchase_id = p.id and pay.voided_at is null
            ), 0) as paid
     from vendor_purchases p
     where p.vendor_id = $1 and p.voided_at is null
     order by p.purchase_date, p.id`,
    [vendorId],
  );

  return rows.rows.map((row) => ({
    id: row.id,
    purchaseDate: isoDate(row.purchase_date),
    remainingPaise: Math.max(
      0,
      (dbToPaise(row.amount) ?? 0) - (dbToPaise(row.paid) ?? 0),
    ),
  }));
}

export interface CreatePurchaseInput {
  vendorId: string;
  categoryName: string;
  purchaseDate: string;
  amountPaise: Paise;
  quantity?: number;
  unit?: string;
  description?: string;
  clientRequestId: string;
}

/**
 * Records material received on credit. This is a liability only:
 * no cash movement, no expense, nothing in today's drawer maths.
 */
export async function createVendorPurchase(
  input: CreatePurchaseInput,
): Promise<MutationResult> {
  if (!isISODate(input.purchaseDate)) {
    return { ok: false, error: "The purchase date is not valid." };
  }
  const amount = assertNonNegative(input.amountPaise, "purchase amount");
  if (amount === 0) {
    return { ok: false, error: "The purchase amount must be more than zero." };
  }

  try {
    return await transaction(async (client: PoolClient) => {
      const vendor = await client.query<{ id: string; name: string }>(
        `select id, name from vendors where id = $1`,
        [input.vendorId],
      );
      if (!vendor.rows[0]) {
        return { ok: false as const, error: "That vendor no longer exists." };
      }

      const category = await resolveCategory(client, input.categoryName);
      if (category.created) {
        await writeAudit(client, {
          entityType: "expense_category",
          entityId: category.id,
          action: "create",
          after: { name: category.name },
          reason: "Created while entering a credit purchase",
        });
      }

      const description = (input.description ?? "").trim().slice(0, 500);
      const inserted = await client.query<{ id: string }>(
        `insert into vendor_purchases (
           vendor_id, category_id, purchase_date, amount,
           quantity, unit, description, client_request_id
         ) values ($1, $2, $3, $4, $5, $6, $7, $8)
         returning id`,
        [
          input.vendorId,
          category.id,
          input.purchaseDate,
          paiseToDb(amount),
          input.quantity && input.quantity > 0 ? input.quantity : null,
          input.unit?.trim().slice(0, 20) || null,
          description,
          input.clientRequestId,
        ],
      );

      await writeAudit(client, {
        entityType: "vendor_purchase",
        entityId: inserted.rows[0].id,
        action: "create",
        after: {
          vendor: vendor.rows[0].name,
          category: category.name,
          purchaseDate: input.purchaseDate,
          amountPaise: amount,
          description,
        },
      });

      return { ok: true as const, id: inserted.rows[0].id };
    });
  } catch (error) {
    return describeError(error, "createVendorPurchase");
  }
}

export interface CreatePaymentInput {
  vendorId: string;
  paymentDate: string;
  amountPaise: Paise;
  paymentSource: PaymentSource;
  description?: string;
  /** Pay one specific purchase; otherwise the payment is spread FIFO. */
  purchaseId?: string;
  clientRequestId: string;
}

/**
 * Pays a vendor: one cash movement out of the chosen account, one
 * reduction of the vendor's outstanding balance. The original credit
 * purchase stays untouched and is never double-counted as an expense.
 */
export async function createVendorPayment(
  input: CreatePaymentInput,
): Promise<MutationResult> {
  if (!isISODate(input.paymentDate)) {
    return { ok: false, error: "The payment date is not valid." };
  }
  const amount = assertNonNegative(input.amountPaise, "payment amount");

  try {
    return await transaction(async (client: PoolClient) => {
      // Lock the vendor row so two payments cannot both spend the
      // same outstanding balance.
      const vendor = await client.query<{ id: string; name: string }>(
        `select id, name from vendors where id = $1 for update`,
        [input.vendorId],
      );
      if (!vendor.rows[0]) {
        return { ok: false as const, error: "That vendor no longer exists." };
      }
      const vendorName = vendor.rows[0].name;

      const totals = await client.query<{
        purchases: string;
        payments: string;
      }>(
        `select
           (select coalesce(sum(amount), 0) from vendor_purchases
             where vendor_id = $1 and voided_at is null) as purchases,
           (select coalesce(sum(amount), 0) from vendor_payments
             where vendor_id = $1 and voided_at is null) as payments`,
        [input.vendorId],
      );

      const outstanding = calculateVendorOutstanding(
        [
          {
            id: "purchases",
            amountPaise: dbToPaise(totals.rows[0].purchases) ?? 0,
          },
        ],
        [
          {
            id: "payments",
            amountPaise: dbToPaise(totals.rows[0].payments) ?? 0,
          },
        ],
      );

      const validation = validateVendorPaymentAmount(outstanding, amount);
      if (!validation.ok) {
        return { ok: false as const, error: validation.error };
      }

      const openPurchases = await getOpenPurchases(client, input.vendorId);

      let allocations: { purchaseId: string; amountPaise: Paise }[];
      if (input.purchaseId) {
        const target = openPurchases.find((p) => p.id === input.purchaseId);
        if (!target) {
          return {
            ok: false as const,
            error: "That purchase is already fully paid or no longer exists.",
          };
        }
        if (amount > target.remainingPaise) {
          return {
            ok: false as const,
            error: "The payment is more than what is left on that purchase.",
          };
        }
        allocations = [{ purchaseId: target.id, amountPaise: amount }];
      } else {
        const fifo = allocatePaymentFifo(openPurchases, amount);
        if (fifo.unallocatedPaise !== 0) {
          return {
            ok: false as const,
            error: "The payment does not match the vendor's open purchases.",
          };
        }
        allocations = fifo.allocations;
      }

      const description =
        (input.description ?? "").trim().slice(0, 500) ||
        `Payment to ${vendorName}`;

      const inserted = await client.query<{ id: string }>(
        `insert into vendor_payments (
           vendor_id, payment_date, amount, payment_source, description,
           client_request_id
         ) values ($1, $2, $3, $4, $5, $6)
         returning id`,
        [
          input.vendorId,
          input.paymentDate,
          paiseToDb(amount),
          input.paymentSource,
          description,
          input.clientRequestId,
        ],
      );
      const paymentId = inserted.rows[0].id;

      for (const allocation of allocations) {
        await client.query(
          `insert into vendor_payment_allocations (payment_id, purchase_id, amount)
           values ($1, $2, $3)`,
          [paymentId, allocation.purchaseId, paiseToDb(allocation.amountPaise)],
        );
      }

      await insertMovement(client, {
        movementDate: input.paymentDate,
        movementType: "vendor_payment",
        amountPaise: amount,
        description,
        referenceType: "vendor_payment",
        referenceId: paymentId,
        account: input.paymentSource,
        direction: "out",
      });

      await flagReconciliationsFrom(
        client,
        input.paymentDate,
        "A vendor payment was recorded or corrected",
      );

      await writeAudit(client, {
        entityType: "vendor_payment",
        entityId: paymentId,
        action: "create",
        after: {
          vendor: vendorName,
          paymentDate: input.paymentDate,
          amountPaise: amount,
          paymentSource: input.paymentSource,
          allocations,
        },
      });

      return { ok: true as const, id: paymentId };
    });
  } catch (error) {
    return describeError(error, "createVendorPayment");
  }
}

export async function voidVendorPayment(
  id: string,
  reason: string,
): Promise<MutationResult> {
  const trimmed = reason.trim();
  if (!trimmed) {
    return { ok: false, error: "A reason is required to void a payment." };
  }

  try {
    return await transaction(async (client: PoolClient) => {
      const rows = await client.query<{
        id: string;
        vendor_id: string;
        payment_date: Date;
        amount: string;
        payment_source: PaymentSource;
        description: string;
        voided_at: Date | null;
      }>(
        `select id, vendor_id, payment_date, amount, payment_source, description, voided_at
         from vendor_payments where id = $1 for update`,
        [id],
      );
      const payment = rows.rows[0];
      if (!payment) {
        return { ok: false as const, error: "That payment no longer exists." };
      }
      if (payment.voided_at) {
        return { ok: false as const, error: "That payment is already voided." };
      }

      const amountPaise = dbToPaise(payment.amount) ?? 0;
      const paymentDate = isoDate(payment.payment_date);

      // The allocations of a voided payment stop counting because the
      // queries above only sum payments where voided_at is null.
      await client.query(
        `update vendor_payments set voided_at = now(), void_reason = $1 where id = $2`,
        [trimmed, id],
      );

      await insertMovement(client, {
        movementDate: paymentDate,
        movementType: "vendor_payment_reversal",
        amountPaise,
        description: `Voided: ${payment.description}`,
        referenceType: "vendor_payment",
        referenceId: id,
        account: payment.payment_source,
        direction: "in",
      });

      await flagReconciliationsFrom(
        client,
        paymentDate,
        "A vendor payment was voided",
      );

      await writeAudit(client, {
        entityType: "vendor_payment",
        entityId: id,
        action: "void",
        reason: trimmed,
        before: { paymentDate, amountPaise, source: payment.payment_source },
      });

      return { ok: true as const };
    });
  } catch (error) {
    return describeError(error, "voidVendorPayment");
  }
}

export async function voidVendorPurchase(
  id: string,
  reason: string,
): Promise<MutationResult> {
  const trimmed = reason.trim();
  if (!trimmed) {
    return { ok: false, error: "A reason is required to void a purchase." };
  }

  try {
    return await transaction(async (client: PoolClient) => {
      const rows = await client.query<{
        id: string;
        vendor_id: string;
        purchase_date: Date;
        amount: string;
        voided_at: Date | null;
      }>(
        `select id, vendor_id, purchase_date, amount, voided_at
         from vendor_purchases where id = $1 for update`,
        [id],
      );
      const purchase = rows.rows[0];
      if (!purchase) {
        return { ok: false as const, error: "That purchase no longer exists." };
      }
      if (purchase.voided_at) {
        return { ok: false as const, error: "That purchase is already voided." };
      }

      const paid = await client.query<{ total: string }>(
        `select coalesce(sum(a.amount), 0) as total
         from vendor_payment_allocations a
         join vendor_payments pay on pay.id = a.payment_id
         where a.purchase_id = $1 and pay.voided_at is null`,
        [id],
      );
      if ((dbToPaise(paid.rows[0].total) ?? 0) > 0) {
        return {
          ok: false as const,
          error:
            "This purchase has payments against it. Void those payments first.",
        };
      }

      await client.query(
        `update vendor_purchases set voided_at = now(), void_reason = $1 where id = $2`,
        [trimmed, id],
      );

      await writeAudit(client, {
        entityType: "vendor_purchase",
        entityId: id,
        action: "void",
        reason: trimmed,
        before: {
          purchaseDate: isoDate(purchase.purchase_date),
          amountPaise: dbToPaise(purchase.amount) ?? 0,
        },
      });

      return { ok: true as const };
    });
  } catch (error) {
    return describeError(error, "voidVendorPurchase");
  }
}

export interface VendorLedgerEntry {
  date: string;
  kind: "purchase" | "payment";
  id: string;
  description: string;
  amountPaise: Paise;
  runningOutstandingPaise: Paise;
}

export interface VendorLedger {
  vendor: VendorRow;
  entries: VendorLedgerEntry[];
  totalPurchasesPaise: Paise;
  totalPaymentsPaise: Paise;
  outstandingPaise: Paise;
}

export async function getVendorLedger(
  vendorId: string,
): Promise<VendorLedger | null> {
  const vendor = await getVendor(vendorId);
  if (!vendor) return null;

  const purchases = await query<{
    id: string;
    purchase_date: Date;
    amount: string;
    description: string;
    category_name: string | null;
  }>(
    `select p.id, p.purchase_date, p.amount, p.description, c.name as category_name
     from vendor_purchases p
     left join expense_categories c on c.id = p.category_id
     where p.vendor_id = $1 and p.voided_at is null
     order by p.purchase_date, p.id`,
    [vendorId],
  );

  const payments = await query<{
    id: string;
    payment_date: Date;
    amount: string;
    description: string;
  }>(
    `select id, payment_date, amount, description
     from vendor_payments
     where vendor_id = $1 and voided_at is null
     order by payment_date, id`,
    [vendorId],
  );

  const entries: VendorLedgerEntry[] = [
    ...purchases.map((row) => ({
      date: isoDate(row.purchase_date),
      kind: "purchase" as const,
      id: row.id,
      description:
        row.description ||
        row.category_name ||
        "Material received on credit",
      amountPaise: dbToPaise(row.amount) ?? 0,
      runningOutstandingPaise: 0,
    })),
    ...payments.map((row) => ({
      date: isoDate(row.payment_date),
      kind: "payment" as const,
      id: row.id,
      description: row.description || "Payment",
      amountPaise: dbToPaise(row.amount) ?? 0,
      runningOutstandingPaise: 0,
    })),
  ].sort((a, b) => (a.date === b.date ? a.kind.localeCompare(b.kind) : a.date < b.date ? -1 : 1));

  let running = 0;
  for (const entry of entries) {
    running += entry.kind === "purchase" ? entry.amountPaise : -entry.amountPaise;
    entry.runningOutstandingPaise = running;
  }

  const totalPurchases = entries
    .filter((entry) => entry.kind === "purchase")
    .reduce((sum, entry) => sum + entry.amountPaise, 0);
  const totalPayments = entries
    .filter((entry) => entry.kind === "payment")
    .reduce((sum, entry) => sum + entry.amountPaise, 0);

  return {
    vendor,
    entries,
    totalPurchasesPaise: totalPurchases,
    totalPaymentsPaise: totalPayments,
    outstandingPaise: running,
  };
}

export interface VendorOutstandingRow {
  vendorId: string;
  vendorName: string;
  isActive: boolean;
  outstandingPaise: Paise;
}

/** Purchases that still have money left on them, oldest first. */
export async function listOpenPurchases(
  vendorId: string,
): Promise<OpenPurchase[]> {
  const rows = await query<{
    id: string;
    purchase_date: Date;
    amount: string;
    paid: string;
  }>(
    `select p.id, p.purchase_date, p.amount,
            coalesce((
              select sum(a.amount)
              from vendor_payment_allocations a
              join vendor_payments pay on pay.id = a.payment_id
              where a.purchase_id = p.id and pay.voided_at is null
            ), 0) as paid
     from vendor_purchases p
     where p.vendor_id = $1 and p.voided_at is null
     order by p.purchase_date, p.id`,
    [vendorId],
  );

  return rows
    .map((row) => ({
      id: row.id,
      purchaseDate: isoDate(row.purchase_date),
      remainingPaise: Math.max(
        0,
        (dbToPaise(row.amount) ?? 0) - (dbToPaise(row.paid) ?? 0),
      ),
    }))
    .filter((purchase) => purchase.remainingPaise > 0);
}

export async function getVendorOutstanding(): Promise<{
  byVendor: VendorOutstandingRow[];
  totalPaise: Paise;
}> {
  const rows = await query<{
    id: string;
    name: string;
    is_active: boolean;
    purchases: string;
    payments: string;
  }>(
    `select v.id, v.name, v.is_active,
            (select coalesce(sum(p.amount), 0) from vendor_purchases p
              where p.vendor_id = v.id and p.voided_at is null) as purchases,
            (select coalesce(sum(pay.amount), 0) from vendor_payments pay
              where pay.vendor_id = v.id and pay.voided_at is null) as payments
     from vendors v
     order by v.name`,
  );

  const byVendor = rows.map((row) => ({
    vendorId: row.id,
    vendorName: row.name,
    isActive: row.is_active,
    outstandingPaise: calculateVendorOutstanding(
      [{ id: "p", amountPaise: dbToPaise(row.purchases) ?? 0 }],
      [{ id: "m", amountPaise: dbToPaise(row.payments) ?? 0 }],
    ),
  }));

  return {
    byVendor,
    totalPaise: byVendor.reduce((sum, row) => sum + row.outstandingPaise, 0),
  };
}

function describeError(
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
    return { ok: false, error: "That entry was already saved once." };
  }
  console.error(`${context} failed`, error);
  return { ok: false, error: "Could not save to the database. Try again." };
}
