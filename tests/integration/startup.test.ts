import { it, expect, vi, afterEach } from "vitest";
import request from "supertest";
import SwaggerParser from "@apidevtools/swagger-parser";
import { createApp } from "../../src/app.js";
import { holidaySpec } from "../../src/docs/holidays.js";
const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});
it("requires authentication even when Swagger is enabled", async () => {
  const authenticate = (header: string) =>
    header === "Bearer test"
      ? {
          id: "test",
          role: "partner" as const,
          permissions: ["orders:read", "orders:create"],
        }
      : undefined;
  await request(createApp({ logger, authenticate })).get("/docs/").expect(404);
  const api = request(
    createApp({ logger, authenticate, swaggerEnabled: true }),
  );
  await api.get("/docs/").expect(200);
  await api.get("/openapi.json").expect(401);
  const auth = { Authorization: "Bearer test" };
  const contract = (await api.get("/openapi.json").set(auth).expect(200)).body;
  expect(contract.security).toEqual([{ accessToken: [] }]);
  for (const spec of [contract, holidaySpec]) {
    await SwaggerParser.validate(JSON.parse(JSON.stringify(spec)));
  }
  const path = "/api/v1/orders";
  const post = contract.paths[path].post;
  const body = post.requestBody.content["application/json"].example;
  await api.get(path + "?userId=u1").expect(401);
  await api.post(path).send(body).expect(401);
  await api
    .post(path)
    .set("Authorization", "Bearer invalid")
    .send(body)
    .expect(401);
  const order = await api.post(path).set(auth).send(body).expect(201);
  expect(order.body.lines).toEqual(
    post.responses["201"].content["application/json"].example.lines,
  );
});
it("rejects a missing authenticator", () => {
  // @ts-expect-error Also guard JavaScript callers at runtime.
  expect(() => createApp({ logger })).toThrow("Authentication is required");
});
it("keeps liveness available when readiness fails", async () => {
  const api = request(
    createApp({
      logger,
      authenticate: () => undefined,
      ready: async () => {
        throw Error("offline");
      },
    }),
  );
  await api.get("/health/live").expect(200);
  await api.get("/health/ready").expect(503);
});
it.each(["development", "test", "production"])(
  "requires a database in %s",
  async (mode) => {
    vi.stubEnv("NODE_ENV", mode);
    vi.stubEnv("DATABASE_URL", undefined);
    await expect(import("../../src/config/environment.js")).rejects.toThrow(
      "DATABASE_URL is required",
    );
  },
);
it.each([
  ["PERSIST_ORDERS", "yes"],
  ["ENABLE_SWAGGER", "yes"],
  ["DATABASE_URL", "http://localhost"],
  ["QUANTITY_PRECISION", "13"],
  ["PORT", "65536"],
])("rejects invalid %s configuration", async (key, value) => {
  vi.stubEnv("DATABASE_URL", "postgres://localhost/test");
  vi.stubEnv(key, value);
  await expect(import("../../src/config/environment.js")).rejects.toThrow();
});

it.each([
  [undefined, false],
  ["false", false],
  ["true", true],
] as const)("configures PERSIST_ORDERS=%s", async (value, expected) => {
  vi.stubEnv("DATABASE_URL", "postgres://localhost/test");
  vi.stubEnv("PERSIST_ORDERS", value);
  expect((await import("../../src/config/environment.js")).persistOrders).toBe(
    expected,
  );
});
