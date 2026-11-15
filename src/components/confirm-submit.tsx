"use client";

import type { ReactNode } from "react";

import { dangerButtonClass } from "@/components/ui";

/**
 * A submit button that asks before doing something irreversible.
 * The question names the consequence, not just "are you sure".
 */
export function ConfirmSubmit({
  children,
  question,
  className = dangerButtonClass,
}: {
  children: ReactNode;
  question: string;
  className?: string;
}) {
  return (
    <button
      type="submit"
      className={className}
      onClick={(event) => {
        if (!window.confirm(question)) event.preventDefault();
      }}
    >
      {children}
    </button>
  );
}
