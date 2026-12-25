import { DatabaseError } from "pg";

const retryable = new Set(["40P01", "40001", "55P03"]);
export function retryableCode(error: unknown) {
  return error instanceof DatabaseError &&
    error.code &&
    retryable.has(error.code)
    ? error.code
    : undefined;
}
export class TransactionExhausted extends Error {
  constructor(
    readonly sqlState: string,
    cause: unknown,
  ) {
    super("Database transaction retry limit reached", { cause });
  }
}
