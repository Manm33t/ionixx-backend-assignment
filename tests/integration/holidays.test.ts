import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import request from "supertest";
import { it, expect, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { PostgresHolidays } from "../../src/repositories/postgres.holidays.js";
import { HolidayService } from "../../src/services/holiday.service.js";
import { holidays } from "../../src/config/holidays.js";

it.skipIf(!process.env.TEST_DATABASE_URL)(
  "protects holiday CRUD and synchronizes CSV after concurrent changes",
  async () => {
    const schema = "hol_" + randomUUID().replaceAll("-", "");
    const pool = new Pool({
      connectionString: process.env.TEST_DATABASE_URL,
      options: "-c search_path=" + schema,
    });
    const dir = await mkdtemp(join(tmpdir(), "calendar-"));
    const file = join(dir, "holidays.csv");
    const csv = () => readFile(file, "utf8");
    const path = "/api/v1/holidays";
    const repo = new PostgresHolidays(pool, file);
    const api = request(
      createApp({
        logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
        authenticate: () => undefined,
        holidayApi: {
          service: new HolidayService(repo),
          authenticate: (h) =>
            h === "Bearer admin"
              ? {
                  id: "test",
                  role: "admin",
                  permissions: ["holidays:read", "holidays:write"],
                }
              : undefined,
        },
      }),
    );
    const auth = { Authorization: "Bearer admin" };
    const row = { date: "2027-01-01", name: 'Day, "One"' };
    const item = path + "/" + row.date;
    try {
      await pool.query("CREATE SCHEMA " + schema);
      await pool.query(await readFile("db/001_orders.sql", "utf8"));
      await repo.synchronize();
      await api
        .get(path + "/openapi.json")
        .set(auth)
        .expect(200);
      await api.options(path).set(auth).expect(204);
      await api.put(path).set(auth).expect(405);
      await api.get(path).expect(401);
      await api
        .post(path)
        .set("Authorization", "Bearer user")
        .send(row)
        .expect(401);
      await api.delete(item).expect(401);
      await api
        .post(path)
        .set(auth)
        .send({ ...row, date: "2027-02-29" })
        .expect(400);
      await api.post(path).set(auth).send(row).expect(201, row);
      await api.get(item).set(auth).expect(200, row);
      expect(await csv()).toContain('2027-01-01,"Day, ""One"""');
      await api.post(path).set(auth).send(row).expect(409);
      await api.patch(item).set(auth).send({}).expect(400);
      await api
        .patch(item)
        .set(auth)
        .send({ date: "2027-01-02", name: "Moved" })
        .expect(200);
      await api.get(item).set(auth).expect(404);
      expect(await csv()).toBe('date,name\n2027-01-02,"Moved"\n');
      await Promise.all(
        ["03", "04"].map((day) =>
          api
            .post(path)
            .set(auth)
            .send({ date: "2027-01-" + day, name: "Test" })
            .expect(201),
        ),
      );
      const result = await api.get(path).set(auth).expect(200);
      expect(result.body.note).toContain("Amazon S3");
      expect([...holidays(await csv())]).toEqual([
        "2027-01-02",
        "2027-01-03",
        "2027-01-04",
      ]);
      await api
        .delete(path + "/2027-01-02")
        .set(auth)
        .expect(204);
      expect(await csv()).not.toContain("Moved");
      const broken = new PostgresHolidays(pool, join(dir, "missing", "file"));
      await expect(
        broken.change({ kind: "create", data: row }),
      ).rejects.toThrow();
      expect(await repo.list(row.date)).toEqual([]);
    } finally {
      await pool.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
      await pool.end();
      await rm(dir, { recursive: true });
    }
  },
);
