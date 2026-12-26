import { expect, it, vi } from "vitest";
import { OrderService } from "../../src/services/order.service.js";
import { MemoryOrders } from "../../src/repositories/memory.orders.js";
import { input } from "../fixtures/order.js";

it("replays a snapshot without consulting pricing or scheduling twice", async () => {
  const execute = vi.fn((now: Date) => now.toISOString());
  const priceFor = vi.fn(() => "100");
  const service = new OrderService({
    store: new MemoryOrders(),
    clock: () => new Date(),
    precision: 3,
    priceFor,
    execute,
  });
  const { order, replayed } = await service.create(input, "key");
  expect(replayed).toBe(false);
  expect(await service.create(input, "key")).toEqual({ order, replayed: true });
  expect(execute).toHaveBeenCalledTimes(1);
  expect(priceFor).toHaveBeenCalledTimes(input.portfolio.length);
});
it("does not persist an order when the holiday provider fails", async () => {
  const store = new MemoryOrders();
  const service = new OrderService({
    store,
    clock: () => new Date(),
    precision: 3,
    priceFor: () => "100",
    execute: async () => {
      throw Error("offline");
    },
  });
  await expect(service.create(input, "key")).rejects.toThrow("offline");
  expect(store.lookup(input.userId, "key")).toBeUndefined();
  expect(store.list(input.userId, 10, 0)).toEqual([]);
});
