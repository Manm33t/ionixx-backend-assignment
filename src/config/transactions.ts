import { z } from "zod";

const integer = (min: number, max: number) =>
  z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().int().min(min).max(max));
const settings = z
  .object({
    DB_MAX_RETRIES: integer(0, 8).default(3),
    DB_RETRY_BASE_DELAY_MS: integer(1, 5000).default(100),
    DB_LOCK_TIMEOUT_MS: integer(1, 600000).default(2000),
    DB_STATEMENT_TIMEOUT_MS: integer(1, 600000).default(8000),
    DB_IDLE_TRANSACTION_TIMEOUT_MS: integer(1, 600000).default(10000),
  })
  .refine((v) => v.DB_LOCK_TIMEOUT_MS < v.DB_STATEMENT_TIMEOUT_MS, {
    message: "DB_LOCK_TIMEOUT_MS must be below DB_STATEMENT_TIMEOUT_MS",
  });
export function transactionConfig(env: NodeJS.ProcessEnv) {
  const v = settings.parse(env);
  return {
    retry: {
      maxRetries: v.DB_MAX_RETRIES,
      baseDelayMs: v.DB_RETRY_BASE_DELAY_MS,
    },
    timeouts: {
      lock_timeout: v.DB_LOCK_TIMEOUT_MS,
      statement_timeout: v.DB_STATEMENT_TIMEOUT_MS,
      idle_in_transaction_session_timeout: v.DB_IDLE_TRANSACTION_TIMEOUT_MS,
    },
  };
}
