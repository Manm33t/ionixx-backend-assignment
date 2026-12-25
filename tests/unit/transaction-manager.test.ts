import { DatabaseError, type Pool } from "pg";
import { expect, it, vi } from "vitest";
import { TransactionManager } from "../../src/database/transaction-manager.js";
import { transactionConfig } from "../../src/config/transactions.js";
function postgresError(code: string) {
  return Object.assign(new DatabaseError("failure", 0, "error"), { code });
}
function fixture() {
  const query = vi.fn(async (command: string) => ({ command }));
  const release = vi.fn();
  const connect = vi.fn(async () => ({ query, release }));
  const manager = new TransactionManager(
    { connect } as unknown as Pool,
    { maxRetries: 1, baseDelayMs: 1 },
    { error: vi.fn(), warn: vi.fn() },
  );
  return { manager, connect, query, release };
}
it("releases and cleans up before retrying a serialization failure at commit", async () => {
  const { manager, query, release } = fixture();
  query
    .mockResolvedValueOnce({ command: "BEGIN" })
    .mockRejectedValueOnce(postgresError("40001"));
  const discard = vi.fn(async () => {});
  const publish = vi.fn(async () => {});
  let count = 0;
  await manager.run(
    "serialization",
    async () => {
      if (count) {
        expect(release).toHaveBeenCalledTimes(1);
        expect(discard).toHaveBeenCalledWith(1);
      }
      return ++count;
    },
    { discard, afterCommit: publish },
  );
  expect(query.mock.calls.flat()).toEqual([
    "BEGIN",
    "COMMIT",
    "ROLLBACK",
    "BEGIN",
    "COMMIT",
  ]);
  expect(publish).toHaveBeenCalledExactlyOnceWith(2);
});
it.each(["23505", "23503", "57014"])("does not retry %s", async (code) => {
  const { manager, connect } = fixture();
  await expect(
    manager.run("fail", async () => {
      throw postgresError(code);
    }),
  ).rejects.toMatchObject({ code });
  expect(connect).toHaveBeenCalledTimes(1);
});
it("does not replay uncertain commits and discards a failed connection", async () => {
  const { manager, query, connect, release } = fixture();
  query
    .mockResolvedValueOnce({ command: "BEGIN" })
    .mockRejectedValue(new Error("socket closed"));
  await expect(manager.run("unknown", async () => 1)).rejects.toThrow(
    "socket closed",
  );
  expect(connect).toHaveBeenCalledTimes(1);
  expect(release).toHaveBeenCalledWith(true);
});
it("does not retry after a successful commit", async () => {
  const { manager, connect, query } = fixture();
  await expect(
    manager.run("publish", async () => 1, {
      afterCommit: async () => {
        throw postgresError("40001");
      },
    }),
  ).rejects.toMatchObject({ code: "40001" });
  expect(connect).toHaveBeenCalledTimes(1);
  expect(query.mock.calls.flat()).toEqual(["BEGIN", "COMMIT"]);
});
it("rejects invalid retry and timeout settings", () => {
  expect(() => transactionConfig({ DB_MAX_RETRIES: "-1" })).toThrow();
  expect(() => transactionConfig({ DB_LOCK_TIMEOUT_MS: "8000" })).toThrow();
  expect(transactionConfig({ DB_MAX_RETRIES: "0" }).retry.maxRetries).toBe(0);
});
