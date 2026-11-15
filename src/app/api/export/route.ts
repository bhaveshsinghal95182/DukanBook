import { getSession } from "@/lib/auth";
import { listCashMovements } from "@/lib/data/accounts";
import { listExpenses } from "@/lib/data/expenses";
import { listReconciliations } from "@/lib/data/reconciliations";
import { formatPaisePlain } from "@/lib/money";

export const dynamic = "force-dynamic";

/**
 * Spreadsheets treat a cell starting with =, +, @, tab or carriage
 * return as a formula. A leading minus counts only when the rest is
 * not a plain number, so real negative amounts stay numeric.
 */
function neutraliseFormula(text: string): string {
  if (/^[=+@\t\r]/.test(text)) return `'${text}`;
  if (text.startsWith("-") && !/^-?\d+(\.\d+)?$/.test(text)) {
    return `'${text}`;
  }
  return text;
}

function cell(value: string | number | null | undefined): string {
  const text =
    value === null || value === undefined
      ? ""
      : neutraliseFormula(String(value));
  if (/[",\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

function toCsv(header: string[], rows: (string | number | null)[][]): string {
  return [header, ...rows]
    .map((row) => row.map(cell).join(","))
    .join("\n");
}

function csvResponse(name: string, body: string): Response {
  return new Response(body, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "no-store",
    },
  });
}

export async function GET(request: Request): Promise<Response> {
  const session = await getSession();
  if (!session) {
    return new Response("Unauthorized", { status: 401 });
  }

  const type = new URL(request.url).searchParams.get("type") ?? "days";

  if (type === "expenses") {
    const expenses = await listExpenses({ includeVoided: true, limit: 5000 });
    const body = toCsv(
      [
        "expense_date",
        "category",
        "amount",
        "payment_source",
        "status",
        "paid_on",
        "description",
        "voided",
        "void_reason",
      ],
      expenses.map((expense) => [
        expense.expenseDate,
        expense.categoryName,
        formatPaisePlain(expense.amountPaise),
        expense.paymentSource,
        expense.status,
        expense.paidOn,
        expense.description,
        expense.voidedAt ? "yes" : "no",
        expense.voidReason,
      ]),
    );
    return csvResponse("dukanbook-expenses.csv", body);
  }

  if (type === "ledger") {
    const movements = await listCashMovements({ limit: 5000 });
    const body = toCsv(
      [
        "date",
        "type",
        "account",
        "direction",
        "from",
        "to",
        "amount",
        "description",
        "reference_type",
        "after_count",
        "reversal_of",
      ],
      movements.map((movement) => [
        movement.movementDate,
        movement.type,
        movement.account,
        movement.direction,
        movement.sourceAccount,
        movement.destinationAccount,
        formatPaisePlain(movement.amountPaise),
        movement.description,
        movement.referenceType,
        movement.isPostClose ? "yes" : "no",
        movement.reversalOf,
      ]),
    );
    return csvResponse("dukanbook-ledger.csv", body);
  }

  const records = await listReconciliations(2000);
  const body = toCsv(
    [
      "business_date",
      "status",
      "closing_drawer",
      "cih1",
      "cih2",
      "cih3",
      "expenses",
      "sales",
      "notes",
    ],
    records.map((record) => {
      return [
        record.businessDate,
        record.status,
        formatPaisePlain(record.closingDrawerPaise),
        formatPaisePlain(record.cih1Paise),
        formatPaisePlain(record.cih2Paise),
        formatPaisePlain(record.cih3Paise),
        formatPaisePlain(record.expensesPaise),
        formatPaisePlain(record.salesPaise),
        record.notes,
      ];
    }),
  );
  return csvResponse("dukanbook-days.csv", body);
}
