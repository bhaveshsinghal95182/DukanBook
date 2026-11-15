import type { Metadata } from "next";
import Link from "next/link";

import { AddVendorForm } from "@/components/vendor-forms";
import {
  Badge,
  Card,
  Empty,
  Page,
  PageHeader,
  RowLink,
  SectionTitle,
  Stat,
} from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { getVendorOutstanding, listVendors } from "@/lib/data/vendors";
import { formatPaise } from "@/lib/money";

export const metadata: Metadata = { title: "Vendors" };

export default async function VendorsPage() {
  await requireSession();

  const [vendors, outstanding] = await Promise.all([
    listVendors(),
    getVendorOutstanding(),
  ]);

  const outstandingById = new Map(
    outstanding.byVendor.map((row) => [row.vendorId, row.outstandingPaise]),
  );

  return (
    <Page>
      <PageHeader
        eyebrow="Credit and payments"
        title="Vendors"
        description="Credit purchases raise what you owe. Payments lower it and take cash from the drawer or CIH."
      />

      <Card className="mt-5">
        <SectionTitle right="All vendors">Outstanding</SectionTitle>
        <div className="mt-3">
          <Stat
            label="Total owed"
            value={formatPaise(outstanding.totalPaise)}
            tone={outstanding.totalPaise > 0 ? "amber" : "muted"}
            size="lg"
          />
        </div>
      </Card>

      <section className="mt-6">
        {vendors.length === 0 ? (
          <Empty
            title="No vendors yet"
            description="Add the people you buy from on credit. Their ledger keeps every purchase and payment in order."
          />
        ) : (
          <div>
            {vendors.map((vendor) => {
              const owed = outstandingById.get(vendor.id) ?? 0;
              return (
                <RowLink key={vendor.id} href={`/vendors/${vendor.id}`}>
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-sm font-medium">
                      {vendor.name}
                      {vendor.isActive ? null : <Badge>Inactive</Badge>}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted">
                      {vendor.phone || vendor.notes || "No note"}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p
                      className={`text-[16px] tabular-nums ${
                        owed > 0 ? "text-ink" : "text-muted"
                      }`}
                    >
                      {formatPaise(owed)}
                    </p>
                    <p className="text-[10px] uppercase tracking-[0.1em] text-muted/70">
                      {owed > 0 ? "owed" : "settled"}
                    </p>
                  </div>
                </RowLink>
              );
            })}
          </div>
        )}
      </section>

      <details className="mt-8 rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <summary className="cursor-pointer text-sm font-medium">
          Add a vendor
        </summary>
        <div className="mt-4">
          <AddVendorForm />
        </div>
      </details>

      <p className="mt-4 text-[11px] leading-relaxed text-muted">
        Vendors are never deleted. Deactivate one from its page when you stop
        buying from them; the ledger stays readable.{" "}
        <Link href="/reports" className="underline underline-offset-2">
          See the monthly report
        </Link>
      </p>
    </Page>
  );
}
