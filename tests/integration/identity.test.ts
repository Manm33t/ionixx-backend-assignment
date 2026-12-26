import { randomBytes, randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dependencies } from "../../src/dependencies.js";
import { transactionConfig } from "../../src/config/transactions.js";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { Pool } from "pg";
import request from "supertest";
import { it, expect, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { passwordHash } from "../../src/services/identity.service.js";
import { input } from "../fixtures/order.js";

it.skipIf(!process.env.TEST_DATABASE_URL).each([false, true])(
  "enforces partner isolation, grants, rotation, deactivation and session revocation with persistOrders=%s",
  async (persistOrders) => {
    const schema = "auth_" + randomUUID().replaceAll("-", "");
    const pool = new Pool({
      connectionString: process.env.TEST_DATABASE_URL,
      options: "-c search_path=" + schema,
    });
    const dir = await mkdtemp(join(tmpdir(), "identity-"));
    await pool.query("CREATE SCHEMA " + schema);
    try {
      for (const file of ["001_orders", "004_identity"])
        await pool.query(await readFile("db/" + file + ".sql", "utf8"));
      const credentials = {
        email: "admin@example.test",
        password: randomUUID(),
      };
      await pool.query("INSERT INTO users(email,password_hash) VALUES($1,$2)", [
        credentials.email,
        await passwordHash(credentials.password),
      ]);
      const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
      const signingKey = randomBytes(32).toString("hex");
      const start = async () => {
        const options = await dependencies(
          pool,
          join(dir, "holidays.csv"),
          logger,
          transactionConfig({}),
          signingKey,
          persistOrders,
        );
        return request(createApp({ logger, ...options }));
      };
      const api = await start();
      const base = "/api/v1",
        orders = base + "/orders",
        partners = base + "/partners",
        holidays = base + "/holidays";
      const login = () =>
        api
          .post(base + "/auth/login")
          .send(credentials)
          .expect(200);
      const refresh = (refresh_token: string) =>
        api.post(base + "/auth/refresh").send({ refresh_token });
      const session = (await login()).body;
      const admin = "Bearer " + session.access_token;
      await api
        .post(base + "/auth/login")
        .send({ ...credentials, password: "wrong" })
        .expect(401);
      await api
        .get(partners)
        .set("Authorization", admin + "x")
        .expect(401);
      await api
        .post(orders)
        .set("Authorization", admin)
        .send(input)
        .expect(403);
      await api.get(partners).set("Authorization", admin).expect(200, []);
      await api.get("/openapi.json").expect(401);
      await api.get("/openapi.json").set("Authorization", admin).expect(200);
      for (const [form, status, code] of [
        [{}, 400, "invalid_request"],
        [{ grant_type: "password" }, 400, "unsupported_grant_type"],
        [{ grant_type: "client_credentials" }, 401, "invalid_client"],
      ] as const) {
        const result = await api
          .post(base + "/oauth/token")
          .type("form")
          .send(form)
          .expect(status);
        expect(result.body).toMatchObject({
          error: code,
          code: code.toUpperCase(),
          message: expect.any(String),
        });
      }
      const provision = async (name: string) =>
        (
          await api
            .post(partners)
            .set("Authorization", admin)
            .send({ name })
            .expect(201)
        ).body;
      const a = await provision("A"),
        b = await provision("B");
      const token = (client: typeof a, scope?: string) =>
        api
          .post(base + "/oauth/token")
          .auth(client.client_id, client.client_secret)
          .type("form")
          .send({ grant_type: "client_credentials", scope });
      const bearer = async (client: typeof a, scope?: string) =>
        "Bearer " + (await token(client, scope).expect(200)).body.access_token;
      await token(a, "partners:manage").expect(400);
      await token({ ...a, client_secret: "wrong" }).expect(401);
      const partner = await bearer(a),
        other = await bearer(b),
        read = await bearer(a, "orders:read");
      const post = (auth: string) =>
        api
          .post(orders)
          .set("Authorization", auth)
          .set("Idempotency-Key", "same")
          .send(input);
      const history = (auth: string) =>
        api
          .get(orders)
          .set("Authorization", auth)
          .query({ userId: input.userId });
      await api.get(partners).set("Authorization", partner).expect(403);
      await api.get(holidays).set("Authorization", partner).expect(200);
      await api
        .delete(holidays + "/2027-01-01")
        .set("Authorization", partner)
        .expect(403);
      await post(read).expect(403);
      const first = (await post(partner).expect(201)).body;
      await history(other).expect(200, []);
      const second = (await post(other).expect(201)).body;
      expect(second.id).not.toBe(first.id);
      await history(read).expect(200, [first]);
      const all = (
        await api.get(orders).set("Authorization", admin).expect(200)
      ).body;
      expect(all.map((row: { partnerId: string }) => row.partnerId)).toEqual([
        b.partner_id,
        a.partner_id,
      ]);
      const filtered = await api
        .get(orders)
        .query({ partnerId: a.partner_id, userId: input.userId })
        .set("Authorization", admin)
        .expect(200);
      expect(filtered.body).toMatchObject([
        { partnerId: a.partner_id, id: first.id },
      ]);
      await api
        .get(orders)
        .query({ partnerId: b.partner_id, userId: input.userId })
        .set("Authorization", partner)
        .expect(400);
      expect(
        (await pool.query("SELECT count(*)::int AS n FROM orders")).rows[0].n,
      ).toBe(persistOrders ? 2 : 0);
      const restarted = await start();
      await restarted
        .get(orders)
        .query({ userId: input.userId })
        .set("Authorization", partner)
        .expect(200, persistOrders ? [first] : []);
      const retry = await restarted
        .post(orders)
        .set("Authorization", partner)
        .set("Idempotency-Key", "same")
        .send(input)
        .expect(201)
        .expect("Idempotency-Replayed", String(persistOrders));
      expect(retry.body.id === first.id).toBe(persistOrders);
      const rotated = (
        await api
          .post(partners + "/" + a.partner_id + "/rotate")
          .set("Authorization", admin)
          .expect(200)
      ).body;
      await token(a).expect(401);
      await history(partner).expect(401);
      await history(await bearer(rotated)).expect(200, [first]);
      await api
        .delete(partners + "/" + b.partner_id)
        .set("Authorization", admin)
        .expect(204);
      await history(other).expect(401);
      const next = (await refresh(session.refresh_token).expect(200)).body;
      await refresh(session.refresh_token).expect(400);
      await refresh(next.refresh_token).expect(400);
      await history(admin).expect(401);
      const fresh = (await login()).body;
      await api
        .post(base + "/auth/logout")
        .send({ refresh_token: fresh.refresh_token })
        .expect(204);
      await history("Bearer " + fresh.access_token).expect(401);
      await pool.query("UPDATE users SET active=false");
      await api
        .post(base + "/auth/login")
        .send(credentials)
        .expect(401);
    } finally {
      await pool.query("DROP SCHEMA " + schema + " CASCADE");
      await pool.end();
      await rm(dir, { recursive: true });
    }
  },
);
