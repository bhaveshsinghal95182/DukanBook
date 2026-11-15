import { AppHeader } from "@/components/app-header";
import { MobileNav } from "@/components/nav-links";
import { requireSession } from "@/lib/auth";

export default async function BookLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireSession();

  return (
    <div className="flex min-h-dvh flex-col">
      <AppHeader />
      <main className="flex-1">{children}</main>
      <MobileNav />
    </div>
  );
}
