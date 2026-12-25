import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import request from "supertest";
import { expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { transactionConfig } from "../../src/config/transactions.js";
import { TransactionManager } from "../../src/database/transaction-manager.js";
import { PostgresOrders } from "../../src/repositories/postgres.orders.js";
import { input } from "../fixtures/order.js";

const testDb = it.skipIf(!process.env.TEST_DATABASE_URL);
async function isolated(
  lockTimeout: number,
  test: (pool: Pool) => Promise<void>,
) {
  const schema = "tx_" + randomUUID().replaceAll("-", "");
  const { timeouts } = transactionConfig({
    DB_LOCK_TIMEOUT_MS: String(lockTimeout),
  });
  const pool = new Pool({
    connectionString: process.env.TEST_DATABASE_URL,
    options: "-c search_path=" + schema,
    ...timeouts,
    max: 2,
    connectionTimeoutMillis: 3000,
  });
  try {
    await pool.query("CREATE SCHEMA " + schema);
    await test(pool);
  } finally {
    try {
      await pool.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
    } finally {
      await pool.end();
    }
  }
}

testDb(
  "recovers a real PostgreSQL deadlock and commits each logical update once",
  async () => {
    await isolated(4500, async (pool) => {
      await pool.query(
        "CREATE TABLE counters(id int PRIMARY KEY, n int NOT NULL); INSERT INTO counters VALUES(1,0),(2,0)",
      );
      const log = { warn: vi.fn(), error: vi.fn() };
      const manager = new TransactionManager(
        pool,
        { maxRetries: 2, baseDelayMs: 5 },
        log,
      );
      let arrivals = 0;
      let unlock!: () => void;
      const ready = new Promise<void>((resolve) => {
        unlock = resolve;
      });
      const increment = "UPDATE counters SET n=n+1 WHERE id=$1";
      function worker(first: number) {
        let attempt = 0;
        return manager.run("counter", async (db) => {
          await db.query(increment, [first]);
          if (++attempt === 1) {
            // Neither worker can request its second row before both hold the first.
            if (++arrivals === 2) unlock();
            await ready;
          }
          await db.query(increment, [3 - first]);
        });
      }
      const results = await Promise.allSettled([worker(1), worker(2)]);
      expect(results.map((r) => r.status)).toEqual(["fulfilled", "fulfilled"]);
      expect(log.warn).toHaveBeenCalledExactlyOnceWith(
        "Retrying database transaction",
        expect.objectContaining({ sqlState: "40P01", attempt: 1 }),
      );
      expect((await pool.query("SELECT n FROM counters")).rows).toEqual([
        { n: 2 },
        { n: 2 },
      ]);
    });
  },
  15000,
);

testDb(
  "returns 503 on exhausted lock waits and permits a clean order retry",
  async () => {
    await isolated(60, async (pool) => {
      for (const file of ["001_orders", "004_identity"])
        await pool.query(await readFile("db/" + file + ".sql", "utf8"));
      const id = randomUUID();
      await pool.query("INSERT INTO partners(id,name) VALUES($1,'Test')", [id]);
      const logger = { info: vi.fn(), error: vi.fn(), warn: vi.fn() };
      const manager = new TransactionManager(
        pool,
        { maxRetries: 1, baseDelayMs: 5 },
        logger,
      );
      const api = request(
        createApp({
          logger,
          store: new PostgresOrders(pool, manager),
          authenticate: () => ({
            id,
            role: "partner",
            permissions: ["orders:create"],
          }),
        }),
      );
      const post = () =>
        api.post("/api/v1/orders").set("Idempotency-Key", "busy").send(input);
      const blocker = await pool.connect();
      try {
        await blocker.query("BEGIN");
        await blocker.query("LOCK TABLE order_lines IN SHARE MODE");
        const result = await post().expect(503).expect("Retry-After", "1");
        expect(result.body.code).toBe("DATABASE_BUSY");
        expect(logger.error).toHaveBeenCalledWith(
          "Transaction retries exhausted",
          expect.objectContaining({ attempt: 2, sqlState: "55P03" }),
        );
        expect(
          (await pool.query("SELECT count(*) FROM orders")).rows[0].count,
        ).toBe("0");
      } finally {
        await blocker.query("ROLLBACK");
        blocker.release();
      }
      const order = await post().expect(201);
      await post().expect(201, order.body);
    });
  },
  10000,
);
