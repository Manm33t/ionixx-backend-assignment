import { describe, it, expect, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { input } from "../fixtures/order.js";
import { MemoryOrders } from "../../src/repositories/memory.orders.js";
const path = "/api/v1/orders";
const clock = () => new Date("2026-12-26T12:45:00Z");
function setup(store = new MemoryOrders()) {
  const logger = { info: vi.fn(), error: vi.fn(), warn: vi.fn() };
  const app = createApp({
    logger,
    authenticate: () => ({
      id: "test",
      role: "partner",
      permissions: ["orders:read", "orders:create"],
    }),
    clock,
    closed: new Set(["2026-12-28"]),
    store,
  });
  const api = request(app);
  return {
    logger,
    api,
    post: (data: object = input, key = "abc") =>
      api.post(path).set("Idempotency-Key", key).send(data),
    get: () => api.get(path).query({ userId: "u1" }),
  };
}
describe("orders", () => {
  it("prices, schedules, logs and preserves the original snapshot", async () => {
    const store = new MemoryOrders();
    const { post, get, logger } = setup(store);
    const { body } = await post().expect(201);
    expect(body.executeAt).toBe("2026-12-29T00:00:00.000Z");
    expect(body.lines).toMatchObject([
      { price: "100.00", quantity: "0.600" },
      { price: "80.00", quantity: "0.500" },
    ]);
    store.list("u1", 1, 0, {
      role: "partner",
      partnerId: "test",
    })[0].lines[0].symbol = "mutated";
    expect((await get()).body).toEqual([body]);
    expect(logger.info).toHaveBeenCalledWith(
      "request",
      expect.objectContaining({
        route: path,
        status: 201,
        durationMs: expect.any(Number),
      }),
    );
    await setup().get().expect(200, []);
  });
  it("replays per user, detects conflicts and paginates newest first", async () => {
    const { post, get } = setup();
    const [a, b] = await Promise.all([post(), post()]);
    expect(a.body).toEqual(b.body);
    await post({ ...input, userId: "u2" }).expect(201);
    await post({ ...input, side: "SELL" }).expect(409);
    const sell = await post({ ...input, side: "SELL" }, "other").expect(201);
    expect((await get()).body).toEqual([sell.body, a.body]);
    await get().query({ limit: 1, offset: 1 }).expect(200, [a.body]);
    await get().query({ offset: 3 }).expect(200, []);
  });
  it.each([
    { amount: 10 },
    { side: "SHORT" },
    { portfolio: [] },
    { amount: "1.234" },
    { amount: "-1" },
  ])("rejects %j", async (patch) => {
    await setup()
      .post({ ...input, ...patch })
      .expect(400);
  });
  it("does not reserve keys or write history on rejection", async () => {
    const { post, get, logger } = setup();
    const [a, b] = input.portfolio;
    for (const portfolio of [
      [a],
      [a, { ...b, symbol: "aapl" }],
      [a, { ...b, price: "0" }],
    ])
      await post({ ...input, portfolio }).expect(422);
    await post({ ...input, amount: "0.01" }).expect(422);
    await get().expect(200, []);
    expect(logger.info).toHaveBeenCalledWith(
      "request",
      expect.objectContaining({ status: 422 }),
    );
    await post().expect(201);
  });
  it("handles malformed JSON, bad queries and persistence errors", async () => {
    const store = new MemoryOrders();
    vi.spyOn(store, "save").mockImplementation(() => {
      throw Error("private");
    });
    const { api, get, post } = setup(store);
    await api.post(path).type("json").send("{").expect(400);
    await api.get(path).expect(400);
    await get().query({ limit: 101 }).expect(400);
    expect((await post().expect(500)).text).not.toContain("private");
    await get().expect(200, []);
  });
});
it("rejects invalid precision at startup", () => {
  expect(() =>
    createApp({
      logger: console,
      authenticate: () => undefined,
      precision: -1,
    }),
  ).toThrow();
});
describe("HTTP validation", () => {
  it("distinguishes missing routes and unsupported methods", async () => {
    const { api } = setup();
    await api.get("/unknown").expect(404);
    await api.put(path).expect("Allow", "GET, HEAD, POST, OPTIONS").expect(405);
    await api
      .options(path)
      .expect("Allow", "GET, HEAD, POST, OPTIONS")
      .expect(204);
    await api.head(path).query({ userId: "u1" }).expect(200);
  });
  it("distinguishes invalid JSON, unsupported media and excessive size", async () => {
    const { api, get } = setup();
    await api.post(path).type("text").send(JSON.stringify(input)).expect(415);
    await api.post(path).type("json").send("{").expect(400);
    await api
      .post(path)
      .send({ padding: "a".repeat(131072) })
      .expect(413);
    await get().expect(200, []);
  });
  it("reports the invalid field and leaves history empty", async () => {
    const { post, get } = setup();
    const header = await post(input, "bad key").expect(400);
    expect(header.body.details[0].field).toBe("Idempotency-Key");
    const invalid = await post({
      ...input,
      portfolio: [{ symbol: "...", weightPercent: "100" }],
    }).expect(400);
    expect(invalid.body.details[0].field).toBe("portfolio.0.symbol");
    await post({ ...input, amount: "0" }).expect(422);
    await post({
      ...input,
      portfolio: [...input.portfolio, { symbol: "X", weightPercent: "0" }],
    }).expect(422);
    await get().expect(200, []);
  });
});

it("accepts 500 positions and rejects 501 without adding history", async () => {
  const { post, get } = setup();
  const portfolio = Array.from({ length: 500 }, (_, i) => ({
    symbol: "S" + i,
    weightPercent: "0.2",
  }));
  const order = await post({ ...input, portfolio }).expect(201);
  expect(order.body.lines).toHaveLength(500);
  await post(
    { ...input, portfolio: [...portfolio, portfolio[0]] },
    "too-large",
  ).expect(400);
  expect((await get()).body).toHaveLength(1);
});
it("records independent concurrent requests with distinct keys", async () => {
  const { post, get } = setup();
  const results = await Promise.all(
    Array.from({ length: 12 }, (_, i) => post(input, "key-" + i).expect(201)),
  );
  expect(new Set(results.map((r) => r.body.id)).size).toBe(12);
  expect((await get()).body).toHaveLength(12);
});
