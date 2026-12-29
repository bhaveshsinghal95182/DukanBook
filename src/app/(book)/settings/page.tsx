import type { Metadata } from "next";

import { logoutAction } from "@/app/actions";
import { Pagination } from "@/components/pagination";
import {
  AddCategoryForm,
  CategoryRowEditor,
  StartingCashForm,
} from "@/components/settings-forms";
import {
  Card,
  Page,
  PageHeader,
  SectionTitle,
  secondaryButtonClass,
} from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { listAudit } from "@/lib/data/audit";
import { listCategories } from "@/lib/data/expenses";
import { getAccountingSettings } from "@/lib/data/settings";
import { formatDateTime } from "@/lib/dates";
import {
  offsetFor,
  pageCountFor,
  pageFromParam,
  pageHref,
} from "@/lib/pagination";

export const metadata: Metadata = { title: "Settings" };

const AUDIT_PAGE_SIZE = 20;

type PageProps = {
  searchParams: Promise<{ auditPage?: string }>;
};

export default async function SettingsPage({ searchParams }: PageProps) {
  await requireSession();

  const { auditPage } = await searchParams;
  const [settings, categories, auditHead] = await Promise.all([
    getAccountingSettings(),
    listCategories(true),
    listAudit({ limit: 1 }),
  ]);

  const auditPageCount = pageCountFor(auditHead.total, AUDIT_PAGE_SIZE);
  const page = pageFromParam(auditPage, auditHead.total, AUDIT_PAGE_SIZE);
  const audit = await listAudit({
    limit: AUDIT_PAGE_SIZE,
    offset: offsetFor(page, AUDIT_PAGE_SIZE),
  });

  return (
    <Page>
      <PageHeader
        eyebrow="Setup and trail"
        title="Settings"
        description="The cash the book starts from, the categories you use, and every change ever made."
      />

      <div className="mt-6 space-y-5">
        <Card>
          <SectionTitle
            right={settings.openingCihPaise === null ? "Not set" : "Saved"}
          >
            Starting cash in hand
          </SectionTitle>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">
            The cash in the shop on the day the book starts. The first saved
            day is measured against it, so the pile that was already there is
            not counted as sales.
          </p>
          <StartingCashForm
            startingCihPaise={settings.openingCihPaise}
            startingDate={settings.openingDate}
          />
        </Card>

        <Card>
          <SectionTitle right={`${categories.length} categories`}>
            Expense categories
          </SectionTitle>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">
            Pick any of these when entering an expense, or type a new one. Rename
            freely; past expenses keep their original category. Deactivating hides
            a category from new entries without touching history.
          </p>

          <div className="mt-4">
            <AddCategoryForm />
          </div>

          <div className="mt-3">
            {categories.map((category) => (
              <CategoryRowEditor key={category.id} category={category} />
            ))}
          </div>
        </Card>

        <Card>
          <SectionTitle right="Newest first">Audit trail</SectionTitle>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">
            Every create, void and correction, with its reason. Nothing financial
            is ever hard-deleted.
          </p>

          {audit.entries.length === 0 ? (
            <p className="mt-4 text-sm text-muted">Nothing recorded yet.</p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {audit.entries.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-baseline justify-between gap-4 border-b border-line/60 pb-2 text-[13px] last:border-b-0"
                >
                  <div className="min-w-0">
                    <p className="font-medium">
                      {entry.entityType.replaceAll("_", " ")} ·{" "}
                      {entry.action.replaceAll("_", " ")}
                    </p>
                    {entry.reason ? (
                      <p className="truncate text-[11px] text-muted">
                        {entry.reason}
                      </p>
                    ) : null}
                  </div>
                  <span className="shrink-0 text-[11px] tabular-nums text-muted">
                    {formatDateTime(entry.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}

          <Pagination
            page={page}
            pageCount={auditPageCount}
            totalLabel={`${audit.total} ${audit.total === 1 ? "entry" : "entries"}`}
            previousHref={
              page > 1
                ? pageHref("/settings", page - 1, "auditPage")
                : null
            }
            nextHref={
              page < auditPageCount
                ? pageHref("/settings", page + 1, "auditPage")
                : null
            }
          />
        </Card>

        <Card>
          <SectionTitle>Data and access</SectionTitle>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <a href="/api/export" className={secondaryButtonClass}>
              Download days CSV
            </a>
            <a href="/api/export?type=expenses" className={secondaryButtonClass}>
              Download expenses CSV
            </a>
            <form action={logoutAction}>
              <button
                type="submit"
                className="text-xs text-muted underline decoration-line underline-offset-2 transition-colors hover:text-ink"
              >
                Lock the book
              </button>
            </form>
          </div>
        </Card>
      </div>
    </Page>
  );
}
