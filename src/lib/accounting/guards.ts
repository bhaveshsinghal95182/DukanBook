import { isPaise, type Paise } from "../money";

export class AccountingError extends Error {
  readonly code: string;

  constructor(message: string, code: string) {
    super(message);
    this.name = "AccountingError";
    this.code = code;
  }
}

export function assertPaise(value: number, name: string): Paise {
  if (!isPaise(value)) {
    throw new AccountingError(
      `${name} must be an integer paise amount (got ${value})`,
      "invalid_paise",
    );
  }
  return value;
}

export function assertNonNegative(value: number, name: string): Paise {
  const paise = assertPaise(value, name);
  if (paise < 0) {
    throw new AccountingError(
      `${name} cannot be negative (got ${paise})`,
      "negative_amount",
    );
  }
  return paise;
}
