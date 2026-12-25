import { expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { httpConfig } from "../../src/config/http.js";
import { httpServer } from "../../src/config/http-server.js";
const origin = "http://localhost:5173";
const path = "/api/v1/orders";
function setup(max = "100") {
  const logger = { info: vi.fn(), error: vi.fn(), warn: vi.fn() };
  const app = createApp({
    logger,
    http: httpConfig({
      CORS_ALLOWED_ORIGINS: origin + ", https://ui.example.com",
      RATE_LIMIT_MAX: max,
    }),
    authenticate: (token) =>
      token === "Bearer valid"
        ? {
            id: "test",
            role: "partner",
            permissions: ["orders:create", "orders:read"],
          }
        : undefined,
  });
  return { api: request(app), logger };
}
it("permits allowlisted preflights before auth and keeps actual calls protected", async () => {
  const { api } = setup("1");
  await api
    .options(path)
    .set("Origin", origin)
    .set("Access-Control-Request-Method", "POST")
    .set("Access-Control-Request-Headers", "authorization,idempotency-key")
    .expect(204)
    .expect("Access-Control-Allow-Origin", origin)
    .expect("Access-Control-Allow-Headers", /Idempotency-Key/);
  await api
    .get(path)
    .set("Origin", "https://ui.example.com")
    .expect(401)
    .expect("Access-Control-Allow-Origin", "https://ui.example.com");
});
it("does not grant cross-origin access to unlisted sites", async () => {
  const { api } = setup();
  const response = await api
    .options(path)
    .set("Origin", "http://localhost:51730")
    .set("Access-Control-Request-Method", "POST")
    .expect(403);
  expect(response.headers["access-control-allow-origin"]).toBeUndefined();
});
it("limits failed auth by IP while probes stay available", async () => {
  const { api } = setup("1");
  await api.get(path).expect(401);
  const result = await api
    .get(path)
    .set("Origin", origin)
    .expect(429)
    .expect("Retry-After", /\d+/)
    .expect("Access-Control-Allow-Origin", origin);
  expect(result.body.code).toBe("RATE_LIMITED");
  await api.get("/health/ready").expect(200);
});
it("adds security headers and correlates requests without logging query strings", async () => {
  const { api, logger } = setup();
  await api
    .get(path + "?userId=u1")
    .set("X-Request-ID", "req-01")
    .expect("X-Request-ID", "req-01")
    .expect("X-Content-Type-Options", "nosniff")
    .expect("X-Frame-Options", "SAMEORIGIN")
    .expect(401);
  expect(logger.info).toHaveBeenCalledWith(
    "request",
    expect.objectContaining({ requestId: "req-01", route: path }),
  );
  await api
    .get(path)
    .set("X-Request-ID", "invalid id")
    .expect("X-Request-ID", /^[0-9a-f-]{36}$/);
});
it("compresses large JSON responses when requested", async () => {
  const { api } = setup();
  const portfolio = Array.from({ length: 20 }, (_, i) => ({
    symbol: "X" + i,
    weightPercent: "5",
  }));
  const result = await api
    .post(path)
    .set("Authorization", "Bearer valid")
    .set("Accept-Encoding", "gzip")
    .send({ userId: "u1", side: "BUY", amount: "100", portfolio })
    .expect(201)
    .expect("Content-Encoding", "gzip");
  expect(result.body.lines).toHaveLength(20);
});
it("bounds request receipt, headers and idle sockets", () => {
  const server = httpServer(() => {}, 30000);
  expect(server.requestTimeout).toBe(30000);
  expect(server.headersTimeout).toBe(10000);
  expect(server.timeout).toBe(30000);
  expect(server.keepAliveTimeout).toBe(5000);
});
it.each([
  { CORS_ALLOWED_ORIGINS: "*" },
  { CORS_ALLOWED_ORIGINS: "https://example.org/path" },
  { RATE_LIMIT_MAX: "0" },
  { RATE_LIMIT_WINDOW_MS: "-1" },
  { REQUEST_TIMEOUT_MS: "NaN" },
  { LOG_LEVEL: "invalid" },
])("rejects invalid config %j", (env) => {
  expect(() => httpConfig(env)).toThrow();
});
