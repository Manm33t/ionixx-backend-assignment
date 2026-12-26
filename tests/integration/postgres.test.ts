import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { it, expect, vi } from "vitest";
import request from "supertest";
import { PostgresOrders } from "../../src/repositories/postgres.orders.js";
import { databaseSchedule } from "../../src/repositories/postgres.holidays.js";
import { createApp } from "../../src/app.js";

const path = "/api/v1/orders";
it.skipIf(!process.env.TEST_DATABASE_URL)(
  "isolates users, applies live holidays, persists and serializes retries",
  async () => {
    const schema = "test_" + randomUUID().replaceAll("-", "");
    const pool = new Pool({
      connectionString: process.env.TEST_DATABASE_URL,
      options: "-c search_path=" + schema,
    });
    await pool.query("CREATE SCHEMA " + schema);
    try {
      await pool.query(readFileSync("db/001_orders.sql", "utf8"));
      await pool.query(readFileSync("db/004_identity.sql", "utf8"));
      const partner = randomUUID();
      await pool.query("INSERT INTO partners(id,name) VALUES($1,'Test')", [
        partner,
      ]);
      // Start all inserts after every initial lookup missed. This forces
      // the unique-constraint path even on a fast local database.
      let release!: () => void;
      const allReady = new Promise<void>((resolve) => {
        release = resolve;
      });
      let arrivals = 0;
      const make = () =>
        request(
          createApp({
            logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
            store: new PostgresOrders(pool),
            execute: async (now) => {
              if (++arrivals === 8) release();
              await allReady;
              return databaseSchedule(pool, now);
            },
            clock: () => new Date("2027-01-04T12:00Z"),
            authenticate: (h) =>
              h === "Bearer token"
                ? {
                    id: partner,
                    role: "partner",
                    permissions: ["orders:create", "orders:read"],
                  }
                : undefined,
          }),
        );
      const api = make();
      const data = {
        userId: "u1",
        side: "BUY",
        amount: "100.00",
        portfolio: [{ symbol: "XYZ", weightPercent: "100", price: "30" }],
      };
      const post = (key: string) =>
        api
          .post(path)
          .set("Authorization", "Bearer token")
          .set("Idempotency-Key", key);
      await api.get(path).expect(401);
      await api
        .get(path)
        .set("Authorization", "Bearer token")
        .query({ userId: "u2" })
        .expect(200, []);
      const results = await Promise.all(
        Array.from({ length: 8 }, () => post("same").send(data).expect(201)),
      );
      expect(
        results.map((r) => r.headers["idempotency-replayed"]).sort(),
      ).toEqual(["false", ...Array(7).fill("true")]);
      await post("same")
        .send(data)
        .expect(201)
        .expect("Idempotency-Replayed", "true");
      for (const r of results) expect(r.body).toEqual(results[0].body);
      await post("same")
        .send({ ...data, side: "SELL" })
        .expect(409);
      await pool.query("INSERT INTO holidays VALUES ('2027-01-04','Closure')");
      const next = await post("new").send(data).expect(201);
      expect(next.body.executeAt).toBe("2027-01-05T00:00:00.000Z");
      expect(results[0].body.executeAt).toBe("2027-01-04T12:00:00.000Z");
      await make()
        .get(path)
        .set("Authorization", "Bearer token")
        .query({ userId: "u1" })
        .expect(200, [next.body, results[0].body]);
      await pool.query(
        "ALTER TABLE order_lines ADD CONSTRAINT test_failure CHECK(symbol <> 'FAIL')",
      );
      await post("fail")
        .send({
          ...data,
          portfolio: [{ symbol: "FAIL", weightPercent: "100" }],
        })
        .expect(500);
      expect(
        (await pool.query("SELECT count(*) FROM orders")).rows[0].count,
      ).toBe("2");
    } finally {
      await pool.query("DROP SCHEMA " + schema + " CASCADE");
      await pool.end();
    }
  },
);
