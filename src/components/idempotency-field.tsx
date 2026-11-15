"use client";

import { useEffect, useRef } from "react";

/**
 * Gives every financial form a stable idempotency key. The value is filled
 * on mount through the DOM so server and client markup match; without
 * JavaScript the server generates a key instead, and the form still works.
 */
export function IdempotencyField() {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (ref.current && !ref.current.value) {
      ref.current.value = crypto.randomUUID();
    }
  }, []);

  return (
    <input
      ref={ref}
      type="hidden"
      name="clientRequestId"
      defaultValue=""
    />
  );
}
