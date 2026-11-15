import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { LoginForm } from "@/components/login-form";
import { LogoMark } from "@/components/logo-mark";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Unlock",
};

export default async function LoginPage() {
  const session = await getSession();
  if (session) redirect("/");

  return (
    <main className="flex min-h-dvh items-center justify-center px-5 py-12">
      <div className="w-full max-w-95">
        <div className="flex items-center gap-2.5">
          <LogoMark className="h-9 w-9" />
          <span className="font-display text-2xl font-semibold tracking-tight">
            DukanBook
          </span>
        </div>

        <div className="mt-8 rounded-3xl border border-line bg-surface p-6 shadow-[0_24px_60px_-40px_rgba(34,27,20,0.45)] sm:p-7">
          <h1 className="font-display text-[28px] leading-tight tracking-tight">
            The shop&rsquo;s cash book
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Enter your PIN to open the day. One PIN works on every device.
          </p>
          <LoginForm />
        </div>

        <p className="mt-5 px-1 text-xs leading-relaxed text-muted">
          Keep this PIN to yourself. The book stays locked without it.
        </p>
      </div>
    </main>
  );
}
