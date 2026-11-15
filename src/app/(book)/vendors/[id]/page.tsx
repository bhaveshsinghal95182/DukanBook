import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { setVendorActiveAction } from "@/app/finance-actions";
import {
  UpdateVendorForm,
  VendorPaymentForm,
  VendorPurchaseForm,
  VoidVendorEntryForm,
} from "@/components/vendor-forms";
import {
  Card,
  Page,
  PageHeader,
  SectionTitle,
  Stat,
  secondaryButtonClass,
} from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { listCategories } from "@/lib/data/expenses";
import { getVendorLedger, listOpenPurchases } from "@/lib/data/vendors";
import { formatShortDate, todayISO } from "@/lib/dates";
import { formatPaise } from "@/lib/money";

type PageParams = { params: Promise<{ id: string }> };

export async function generateMetadata({
  params,
}: PageParams): Promise<Metadata> {
  const { id } = await params;
  const ledger = await getVendorLedger(id);
  return { title: ledger?.vendor.name ?? "Vendor" };
}

export default async function VendorPage({ params }: PageParams) {
  await requireSession();

  const { id } = await params;
  const ledger = await getVendorLedger(id);
  if (!ledger) notFound();

  const [categories, purchases] = await Promise.all([
    listCategories(),
    listOpenPurchases(id),
  ]);

  return (
    <Page>
      <PageHeader
        eyebrow={ledger.vendor.isActive ? "Vendor ledger" : "Inactive vendor"}
        title={ledger.vendor.name}
        description={
          ledger.vendor.phone
            ? `${ledger.vendor.phone}${ledger.vendor.notes ? ` · ${ledger.vendor.notes}` : ""}`
            : ledger.vendor.notes || undefined
        }
        actions={
          <Link href="/vendors" className={secondaryButtonClass}>
            All vendors
          </Link>
        }
      />

      <Card className="mt-5">
        <SectionTitle right={`${ledger.entries.length} entries`}>
          Running balance
        </SectionTitle>
        <div className="mt-4 grid grid-cols-3 gap-3">
          <Stat label="Credit taken" value={formatPaise(ledger.totalPurchasesPaise)} />
          <Stat label="Paid" value={formatPaise(ledger.totalPaymentsPaise)} />
          <Stat
            label="Outstanding"
            value={formatPaise(ledger.outstandingPaise)}
            tone={ledger.outstandingPaise > 0 ? "amber" : "good"}
          />
        </div>
      </Card>

      <section className="mt-6">
        <div className="flex items-baseline justify-between gap-3 border-b border-ink/15 pb-1.5">
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.14em] text-muted">
            Ledger
          </h2>
          <span className="text-[11px] text-muted">Oldest first</span>
        </div>

        {ledger.entries.length === 0 ? (
          <p className="py-6 text-sm text-muted">
            Nothing recorded yet. Add a credit purchase below.
          </p>
        ) : (
          <div>
            {ledger.entries.map((entry) => (
              <div
                key={`${entry.kind}-${entry.id}`}
                className="border-b border-line/70 py-3 last:border-b-0"
              >
                <div className="flex items-baseline justify-between gap-4">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium">
                        {entry.kind === "purchase" ? "Credit" : "Payment"}
                      </span>
                      <span className="text-[11px] text-muted">
                        {formatShortDate(entry.date)}
                      </span>
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted">
                      {entry.description}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p
                      className={`tabular-nums ${
                        entry.kind === "payment" ? "text-good" : ""
                      }`}
                    >
                      {entry.kind === "payment" ? "−" : "+"}
                      {formatPaise(entry.amountPaise)}
                    </p>
                    <p className="text-[10px] tabular-nums text-muted">
                      {formatPaise(entry.runningOutstandingPaise)} owed
                    </p>
                  </div>
                </div>

                <details className="mt-1.5">
                  <summary className="cursor-pointer text-[11px] text-muted hover:text-ink">
                    Void this entry
                  </summary>
                  <VoidVendorEntryForm kind={entry.kind} id={entry.id} />
                </details>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <VendorPurchaseForm
          vendorId={ledger.vendor.id}
          categories={categories}
          today={todayISO()}
        />
        <VendorPaymentForm
          vendorId={ledger.vendor.id}
          outstandingPaise={ledger.outstandingPaise}
          purchases={purchases}
          today={todayISO()}
        />
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <details className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
          <summary className="cursor-pointer text-sm font-medium">
            Edit vendor details
          </summary>
          <div className="mt-4">
            <UpdateVendorForm vendor={ledger.vendor} />
          </div>
        </details>

        <Card>
          <SectionTitle right={ledger.vendor.isActive ? "Visible" : "Hidden"}>
            Status
          </SectionTitle>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">
            {ledger.vendor.isActive
              ? "Deactivating hides this vendor from new entries. Past purchases and payments stay."
              : "This vendor is hidden from new entries. Its ledger is still here."}
          </p>
          <form action={setVendorActiveAction} className="mt-3">
            <input type="hidden" name="id" value={ledger.vendor.id} />
            <input
              type="hidden"
              name="active"
              value={ledger.vendor.isActive ? "false" : "true"}
            />
            <button type="submit" className={secondaryButtonClass}>
              {ledger.vendor.isActive ? "Deactivate" : "Reactivate"}
            </button>
          </form>
        </Card>
      </div>

      <p className="mt-4 text-[11px] leading-relaxed text-muted">
        Every void keeps its reason in the audit trail.
      </p>
    </Page>
  );
}
