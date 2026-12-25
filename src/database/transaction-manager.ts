import { setTimeout as wait } from "node:timers/promises";
import type { Pool, PoolClient } from "pg";
import { transactionConfig } from "../config/transactions.js";
import { retryableCode, TransactionExhausted } from "./database-errors.js";

type Policy = { maxRetries: number; baseDelayMs: number };
type Log = Pick<import("../config/logger.js").Logger, "warn" | "error">;
type Options<T> = {
  // Keep session locks through publication and never return a locked session to the pool.
  dedicatedSession?: boolean;
  afterCommit?: (value: T) => Promise<void>;
  discard?: (value: T) => Promise<void>;
};

export class TransactionManager {
  constructor(
    private readonly pool: Pool,
    private readonly policy: Policy = transactionConfig({}).retry,
    private readonly log: Log = console,
  ) {}

  async run<T>(
    operation: string,
    work: (db: PoolClient) => Promise<T>,
    options: Options<T> = {},
  ): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      const db = await this.pool.connect();
      let destroy = options.dedicatedSession ?? false;
      let begun = false;
      let committed = false;
      let result: { value: T } | undefined;
      let delayMs: number;
      try {
        await db.query("BEGIN");
        begun = true;
        result = { value: await work(db) };
        const commit = await db.query("COMMIT");
        if (commit.command !== "COMMIT")
          throw Error("Transaction was not committed");
        committed = true;
        await options.afterCommit?.(result.value);
        return result.value;
      } catch (error) {
        // Publication errors and unknown commit outcomes must never replay a mutation.
        if (committed) throw error;
        if (begun) {
          try {
            await db.query("ROLLBACK");
          } catch {
            destroy = true;
            this.log.error("Transaction rollback failed", {
              operation,
              attempt,
            });
          }
        } else destroy = true;
        const sqlState = retryableCode(error);
        if (!sqlState) throw error;
        if (attempt > this.policy.maxRetries) {
          this.log.error("Transaction retries exhausted", {
            operation,
            attempt,
            sqlState,
          });
          throw new TransactionExhausted(sqlState, error);
        }
        const ceiling = Math.min(
          5000,
          this.policy.baseDelayMs * 2 ** (attempt - 1),
        );
        delayMs = Math.floor(Math.random() * (ceiling + 1));
        this.log.warn("Retrying database transaction", {
          operation,
          attempt,
          sqlState,
          delayMs,
        });
      } finally {
        db.release(destroy);
        if (result && options.discard) {
          try {
            await options.discard(result.value);
          } catch {
            this.log.error("Transaction cleanup failed", {
              operation,
              attempt,
            });
          }
        }
      }
      await wait(delayMs);
    }
  }
}
