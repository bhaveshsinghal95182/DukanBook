"use client";

import { useActionState } from "react";

import { loginAction, type LoginState } from "@/app/actions";

const initialState: LoginState = { error: "" };

export function LoginForm() {
  const [state, formAction, pending] = useActionState(loginAction, initialState);

  return (
    <form action={formAction} className="mt-7">
      <label
        htmlFor="pin"
        className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted"
      >
        PIN
      </label>
      <input
        id="pin"
        name="pin"
        type="password"
        inputMode="numeric"
        autoComplete="current-password"
        autoFocus
        required
        maxLength={32}
        placeholder="••••••"
        className="mt-2 h-14 w-full rounded-xl border border-line bg-paper/50 px-4 text-center font-display text-2xl tracking-[0.45em] tabular-nums transition-colors placeholder:text-line focus:border-amber focus:bg-surface focus:outline-none focus:ring-2 focus:ring-amber/15"
      />

      {state.error ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {state.error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className="mt-4 h-12 w-full rounded-xl bg-ink text-sm font-medium text-paper transition-colors hover:bg-ink-soft disabled:opacity-60"
      >
        {pending ? "Opening…" : "Open the book"}
      </button>
    </form>
  );
}
