import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, expect, vi, afterEach } from "vitest";
import request from "supertest";
import SwaggerParser from "@apidevtools/swagger-parser";
import { createApp } from "../../src/app.js";
import { dependencies } from "../../src/dependencies.js";
import { transactionConfig } from "../../src/config/transactions.js";
import { databaseSpec } from "../../src/docs/openapi.js";
import { holidaySpec } from "../../src/docs/holidays.js";
import { input } from "../fixtures/order.js";
const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});
it("validates both OpenAPI profiles and executes the documented default order", async () => {
  const api = request(createApp({ logger }));
  const standalone = (await api.get("/openapi.json").expect(200)).body;
  for (const spec of [standalone, databaseSpec, holidaySpec]) {
    await SwaggerParser.validate(JSON.parse(JSON.stringify(spec)));
  }
  const path = "/api/v1/orders";
  const post = standalone.paths[path].post;
  const order = await api
    .post(path)
    .send(post.requestBody.content["application/json"].example)
    .expect(201);
  expect(order.body.lines).toEqual(
    post.responses["201"].content["application/json"].example.lines,
  );
  expect(standalone.paths["/api/v1/auth/login"]).toBeUndefined();
  await api.get("/docs/").expect(200);
});
it("reads holiday edits without restarting a standalone process", async () => {
  const dir = await mkdtemp(join(tmpdir(), "calendar-start-"));
  const file = join(dir, "calendar.csv");
  const options = () =>
    dependencies(undefined, file, logger, transactionConfig({}), "");
  try {
    await writeFile(file, "day,reason\n");
    await expect(options()).rejects.toThrow("Expected date,name");
    await writeFile(file, "date,name\n");
    const api = request(
      createApp({
        logger,
        ...(await options()),
        clock: () => new Date("2027-01-09T12:00:00Z"),
      }),
    );
    const post = () => api.post("/api/v1/orders").send(input).expect(201);
    expect((await post()).body.executeAt).toBe("2027-01-11T00:00:00.000Z");
    await writeFile(file, "date,name\n2027-01-11,Closed\n");
    expect((await post()).body.executeAt).toBe("2027-01-12T00:00:00.000Z");
  } finally {
    await rm(dir, { recursive: true });
  }
});
it("keeps liveness available when readiness fails", async () => {
  const api = request(
    createApp({
      logger,
      ready: async () => {
        throw Error("offline");
      },
    }),
  );
  await api.get("/health/live").expect(200);
  await api.get("/health/ready").expect(503);
});
it("runs without a database when no database was configured", async () => {
  vi.stubEnv("DATABASE_URL", undefined);
  const db = await import("../../src/config/database.js");
  expect(db.pool).toBeUndefined();
  await db.ready();
});
it.each([
  ["NODE_ENV", "production"],
  ["DATABASE_URL", "http://localhost"],
  ["QUANTITY_PRECISION", "13"],
  ["PORT", "65536"],
])("rejects invalid %s configuration", async (key, value) => {
  vi.stubEnv("DATABASE_URL", undefined);
  vi.stubEnv(key, value);
  await expect(import("../../src/config/environment.js")).rejects.toThrow();
});
